import { describe, expect, it } from "bun:test";
import type { SampleLoader, SmplrPreset } from "smplr";
import { createSampleCache, notesToLoad } from "./shared-loader";

/** A fake smplr loader factory: counts each sample decoded, settles on demand. */
function fakeSmplr() {
  const decoded: string[] = [];
  const pending: (() => void)[] = [];
  const missing = new Set<string>();
  const make = (): Promise<SampleLoader> =>
    Promise.resolve({
      load: (preset: SmplrPreset, options?: unknown) =>
        new Promise((resolve) => {
          const pre = (options as { buffers?: Map<string, AudioBuffer> })
            ?.buffers;
          pending.push(() => {
            const out = new Map<string, AudioBuffer>();
            for (const g of preset.groups)
              for (const r of g.regions) {
                const given = pre?.get(r.sample);
                if (given) {
                  out.set(r.sample, given);
                  continue;
                }
                decoded.push(r.sample);
                if (missing.has(r.sample)) continue;
                out.set(r.sample, {
                  sample: r.sample,
                } as unknown as AudioBuffer);
              }
            resolve(out);
          });
        }),
    } satisfies SampleLoader);
  const settle = async () => {
    for (let i = 0; i < 20; i++) {
      for (const p of pending.splice(0)) p();
      await Promise.resolve();
    }
  };
  return { make, decoded, settle, missing };
}

const preset = (...samples: string[]): SmplrPreset => ({
  samples: { baseUrl: "/piano", formats: ["ogg"] },
  groups: [{ regions: samples.map((sample) => ({ sample })) }],
});

/** Let the cache's deferred sweep run (it waits one macrotask). */
const nextTask = () => new Promise((r) => setTimeout(r, 0));

describe("createSampleCache", () => {
  it("decodes a sample two concurrent loads share once, and hands both the same buffer", async () => {
    const { make, decoded, settle } = fakeSmplr();
    const cache = createSampleCache(make);
    const a = cache
      .loader(new AbortController().signal)
      .load(preset("C3", "E3"));
    const b = cache
      .loader(new AbortController().signal)
      .load(preset("E3", "G3"));
    await settle();
    const [ra, rb] = await Promise.all([a, b]);
    expect(decoded.sort()).toEqual(["C3", "E3", "G3"]);
    expect([...ra.keys()].sort()).toEqual(["C3", "E3"]);
    expect([...rb.keys()].sort()).toEqual(["E3", "G3"]);
    expect(ra.get("E3")).toBe(rb.get("E3")!);
  });

  it("drops a sample once no live loader holds it, and keeps one still held", async () => {
    const { make, decoded, settle } = fakeSmplr();
    const cache = createSampleCache(make);
    const first = new AbortController();
    const second = new AbortController();
    const a = cache.loader(first.signal).load(preset("C3", "E3"));
    const b = cache.loader(second.signal).load(preset("E3"));
    await settle();
    await Promise.all([a, b]);
    expect(cache.size).toBe(2);

    first.abort();
    await nextTask();
    expect(cache.size).toBe(1); // E3: the second loader still holds it

    second.abort();
    await nextTask();
    expect(cache.size).toBe(0);

    // Loaded again, it is decoded again: nothing was kept behind.
    const c = cache.loader(new AbortController().signal).load(preset("C3"));
    await settle();
    await c;
    expect(decoded.sort()).toEqual(["C3", "C3", "E3"]);
  });

  it("hands a re-voiced strip's shared samples over without decoding them again", async () => {
    const { make, decoded, settle } = fakeSmplr();
    const cache = createSampleCache(make);
    const old = new AbortController();
    const a = cache.loader(old.signal).load(preset("C3", "E3"));
    await settle();
    await a;
    // The engine disposes the old voices and builds the new ones in one task.
    old.abort();
    const b = cache
      .loader(new AbortController().signal)
      .load(preset("E3", "G3"));
    await settle();
    await b;
    await nextTask();
    expect(decoded.sort()).toEqual(["C3", "E3", "G3"]);
    expect(cache.size).toBe(2); // C3 dropped, E3 and G3 held
  });

  it("drops nothing while a loader is on its way to its first load", async () => {
    const { make, decoded, settle } = fakeSmplr();
    const cache = createSampleCache(make);
    const old = new AbortController();
    const a = cache.loader(old.signal).load(preset("C3", "E3"));
    await settle();
    await a;
    // Re-voiced: the new loader is handed out in the same task as the old
    // dispose, but loads only once its import lands, a task or more later.
    old.abort();
    const next = cache.loader(new AbortController().signal);
    await nextTask();
    await nextTask();
    expect(cache.size).toBe(2);
    const b = next.load(preset("E3", "G3"));
    await settle();
    await b;
    await nextTask();
    expect(decoded.sort()).toEqual(["C3", "E3", "G3"]);
    expect(cache.size).toBe(2); // C3 dropped once the claim ended
  });

  it("ends a claim with its lifetime, even with no load", async () => {
    const { make, settle } = fakeSmplr();
    const cache = createSampleCache(make);
    const holder = new AbortController();
    const a = cache.loader(holder.signal).load(preset("C3"));
    await settle();
    await a;
    // Handed out, then disposed before it ever loaded.
    const unused = new AbortController();
    cache.loader(unused.signal);
    unused.abort();
    holder.abort();
    await nextTask();
    expect(cache.size).toBe(0); // no claim left open to block the sweep
  });

  it("holds nothing for a load made after its lifetime ended", async () => {
    const { make, settle } = fakeSmplr();
    const cache = createSampleCache(make);
    const gone = new AbortController();
    gone.abort();
    const a = cache.loader(gone.signal).load(preset("C3"));
    await settle();
    expect([...(await a).keys()]).toEqual(["C3"]);
    await nextTask();
    expect(cache.size).toBe(0);
  });

  it("does not remember a sample whose fetch failed", async () => {
    const { make, decoded, settle, missing } = fakeSmplr();
    const cache = createSampleCache(make);
    missing.add("C3");
    const held = cache.loader(new AbortController().signal);
    const a = held.load(preset("C3"));
    await settle();
    expect((await a).size).toBe(0);
    await Promise.resolve();
    missing.delete("C3");
    const b = held.load(preset("C3"));
    await settle();
    expect((await b).size).toBe(1);
    expect(decoded).toEqual(["C3", "C3"]);
  });

  it("reports progress per sample", async () => {
    const { make, settle } = fakeSmplr();
    const seen: [number, number][] = [];
    const p = createSampleCache(make)
      .loader(new AbortController().signal)
      .load(preset("C3", "E3"), {
        onProgress: (loaded, total) => seen.push([loaded, total]),
      });
    await settle();
    await p;
    expect(seen).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it("passes a load with its own decoded buffers straight through, uncached", async () => {
    const { make, settle } = fakeSmplr();
    const cache = createSampleCache(make);
    const buffers = new Map<string, AudioBuffer>([
      ["C3", { own: true } as unknown as AudioBuffer],
    ]);
    const p = cache
      .loader(new AbortController().signal)
      .load(preset("C3"), { buffers });
    await settle();
    expect((await p).get("C3")).toBe(buffers.get("C3")!);
    expect(cache.size).toBe(0);
  });
});

describe("notesToLoad", () => {
  it("names the pitches and the velocity span", () => {
    expect(notesToLoad({ pitches: [60, 64], velocities: [70, 90] })).toEqual({
      notes: [60, 64],
      velocityRange: [70, 90],
    });
  });

  it("loads every key for any pitch", () => {
    expect(notesToLoad({ pitches: "any", velocities: [90, 90] })).toEqual({
      velocityRange: [90, 90],
    });
  });
});
