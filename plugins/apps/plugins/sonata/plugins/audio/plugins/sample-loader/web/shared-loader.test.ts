import { describe, expect, it } from "bun:test";
import type { SampleLoader, SmplrPreset } from "smplr";
import { notesToLoad, withSharedLoads } from "./shared-loader";

/** A fake smplr loader: counts each sample it decodes, settles on demand. */
function fakeLoader() {
  const decoded: string[] = [];
  const pending: (() => void)[] = [];
  const loader: SampleLoader = {
    load: (preset: SmplrPreset) =>
      new Promise((resolve) => {
        pending.push(() => {
          const out = new Map<string, AudioBuffer>();
          for (const g of preset.groups)
            for (const r of g.regions) {
              decoded.push(r.sample);
              out.set(r.sample, { sample: r.sample } as unknown as AudioBuffer);
            }
          resolve(out);
        });
      }),
  };
  const settle = () => {
    for (const p of pending.splice(0)) p();
  };
  return { loader, decoded, settle };
}

const preset = (...samples: string[]): SmplrPreset => ({
  samples: { baseUrl: "/piano", formats: ["ogg"] },
  groups: [{ regions: samples.map((sample) => ({ sample })) }],
});

describe("withSharedLoads", () => {
  it("decodes a sample two concurrent loads share once, and hands both the same buffer", async () => {
    const { loader, decoded, settle } = fakeLoader();
    const shared = withSharedLoads(loader);
    const a = shared.load(preset("C3", "E3"));
    const b = shared.load(preset("E3", "G3"));
    settle();
    const [ra, rb] = await Promise.all([a, b]);
    expect(decoded.sort()).toEqual(["C3", "E3", "G3"]);
    expect([...ra.keys()].sort()).toEqual(["C3", "E3"]);
    expect([...rb.keys()].sort()).toEqual(["E3", "G3"]);
    expect(ra.get("E3")).toBe(rb.get("E3")!);
  });

  it("reports progress per sample", async () => {
    const { loader, settle } = fakeLoader();
    const seen: [number, number][] = [];
    const p = withSharedLoads(loader).load(preset("C3", "E3"), {
      onProgress: (loaded, total) => seen.push([loaded, total]),
    });
    settle();
    await p;
    expect(seen).toEqual([
      [1, 2],
      [2, 2],
    ]);
  });

  it("passes a load with its own decoded buffers straight through", async () => {
    const { loader, decoded, settle } = fakeLoader();
    const buffers = new Map<string, AudioBuffer>();
    const p = withSharedLoads(loader).load(preset("C3", "E3"), { buffers });
    settle();
    await p;
    expect(decoded).toEqual(["C3", "E3"]);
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
