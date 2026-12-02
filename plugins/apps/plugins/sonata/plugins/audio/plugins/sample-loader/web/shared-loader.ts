// `smplr` types only. `import type` is fully erased at compile time, so naming
// these does NOT pull the heavy sample-engine chunk into this module — the
// library itself is reached only through the dynamic `import("smplr")` below,
// for the same reason the piano and soundfont wrappers import it dynamically:
// the chunk must stay off the eager plugin-boot wave.
import type {
  NotesToLoad,
  SampleLoader,
  SampleLoaderLoadOptions,
  SmplrPreset,
  Storage,
} from "smplr";
import type { VoiceRange } from "@plugins/apps/plugins/sonata/plugins/audio/plugins/instruments/web";
import { yieldMacrotask } from "@plugins/packages/plugins/macrotask-yield/core";

/**
 * One sample cache per `AudioContext` and sample source.
 *
 * Keyed WEAKLY on the context on purpose. The audio engine builds a fresh
 * `AudioContext` per mount (and React StrictMode builds two), so a module-level
 * singleton would either hand a stale buffer to a new context — decoded
 * `AudioBuffer`s belong to the context that decoded them and cannot be played
 * through another one — or keep every context that ever existed alive through
 * the samples cached for it. A `WeakMap` gives each context its own caches and
 * lets them go with it.
 *
 * Within a context, one cache per sample SOURCE (its base path): samples are
 * fetched through the storage the source was given, and a source's storage only
 * reaches that source's files (`assetFetchOver`).
 *
 * The cache itself is built synchronously; only smplr's decoder behind it is
 * reached through the dynamic import (kept off the eager plugin-boot wave), so
 * a loader can be handed out — and claim its place — in the very task its
 * instrument is created in.
 */
const caches = new WeakMap<BaseAudioContext, Map<string, SampleCache>>();

/** Where an instrument's samples come from: a base path and the fetch reaching it. */
export interface SampleSource {
  /** The base the instrument's sample URLs are under. */
  readonly base: string;
  /** smplr's storage: fetches a URL under `base` over the host's transport. */
  readonly storage: Storage;
}

/**
 * The `SampleLoader` a smplr instrument built against `ctx` is given as its
 * `loader` option, holding what it loads until `lifetime` aborts.
 *
 * Every loader of one context and source shares one cache of decoded samples:
 * the engine builds one voice manager per TRACK, so a two-hand piano score
 * creates two `SplendidGrandPiano` instances, and a sample both need is fetched
 * and decoded once. A sample stays decoded exactly as long as some live loader
 * holds it: aborting `lifetime` (the instrument's dispose) lets go of
 * everything that loader loaded, and a sample nobody holds any more is dropped
 * — so a tab holds the samples its current strips use, never every sample it
 * ever played. The lifetime is a required argument so no instrument can take a
 * loader without saying when it is done with it.
 */
export function sharedSampleLoader(
  ctx: BaseAudioContext,
  source: SampleSource,
  lifetime: AbortSignal,
): SampleLoader {
  let bySource = caches.get(ctx);
  if (!bySource) {
    bySource = new Map();
    caches.set(ctx, bySource);
  }
  let cache = bySource.get(source.base);
  if (!cache) {
    // Renamed on destructure: smplr exports the factory and the interface it
    // produces under one name, and this module names the interface already.
    // Every instrument of one context is built by one host, under one
    // transport, so one source's first storage serves all its callers.
    const { storage } = source;
    cache = createSampleCache(() =>
      import("smplr").then(({ SampleLoader: createLoader }) =>
        createLoader(ctx, { storage }),
      ),
    );
    bySource.set(source.base, cache);
  }
  return cache.loader(lifetime);
}

/** The decoded samples of one context and source, held per loader. */
export interface SampleCache {
  /** A loader whose loads are held until `lifetime` aborts. */
  loader(lifetime: AbortSignal): SampleLoader;
  /** How many samples are decoded or being decoded (for tests). */
  readonly size: number;
}

interface Entry {
  readonly buffer: Promise<AudioBuffer | undefined>;
  /** How many live loaders hold this sample. */
  holders: number;
}

/**
 * Our own cache of decoded samples, in place of smplr's loader's URL cache.
 *
 * smplr's `SampleLoader` keeps every buffer it ever decoded in a plain `Map`
 * keyed by URL, with no way to evict. A Sonata tab's `AudioContext` lives as
 * long as its player, so with one shared smplr loader every song opened and
 * every transposition added samples that were never freed, up to the whole
 * 561 MB piano. So smplr's loader is used only to fetch and decode ONE sample
 * (a fresh one per sample, its URL cache dying with it), and the cache is this:
 * one entry per sample file, refcounted by the loaders holding it.
 *
 * - **Joined while in flight.** An entry is written when its decode starts, so
 *   two piano tracks loading in the same reconcile tick decode a shared sample
 *   once. The join is per SAMPLE, not per preset: each track loads only the
 *   samples covering its own notes, so their presets differ while their
 *   samples overlap.
 * - **Dropped when nobody holds it** — but never while a loader is still on
 *   its way to its first load. The engine re-voices a strip (a transposition,
 *   a note edit) by disposing its voices and building new ones in the same
 *   task; the new instrument gets its loader in that task, but only loads once
 *   the smplr chunk's import lands, which in Chrome can be a later task. So a
 *   loader CLAIMS the cache from the moment it is handed out until its first
 *   load (or its lifetime's end), and no sample is dropped while any claim is
 *   open: the samples the old and new ranges share are taken over instead of
 *   being dropped and decoded again. The sweep itself runs one macrotask after
 *   the last holder or claim lets go.
 * - **A failure is not remembered.** A sample whose fetch failed (smplr warns
 *   and answers no buffer) or rejected leaves the cache at once, so the next
 *   load retries it; the rejection itself reaches every joined caller, whose
 *   `loaded` the engine surfaces as a load error.
 *
 * A load that injects pre-decoded `buffers` is passed straight through to a
 * fresh smplr loader and never cached: smplr's `Soundfont` decodes its samples
 * itself and hands them in under a preset whose `baseUrl` is empty and whose
 * sample names are bare note names, so two DIFFERENT soundfont patches name the
 * same samples identically, and caching them would give one patch the other's
 * sound. Those buffers live and die with their instrument.
 */
export function createSampleCache(
  smplrLoader: () => Promise<SampleLoader>,
): SampleCache {
  const entries = new Map<string, Entry>();
  let sweepQueued = false;
  /** Loaders handed out that have not loaded yet (nor ended). */
  let claims = 0;

  const forget = (key: string, entry: Entry) => {
    if (entries.get(key) === entry) entries.delete(key);
  };

  const sweep = () => {
    sweepQueued = false;
    if (claims > 0) return; // re-queued when the last claim settles
    for (const [key, entry] of entries) {
      if (entry.holders === 0) entries.delete(key);
    }
  };
  /** Drop, one macrotask from now, every sample nobody holds by then. */
  const queueSweep = () => {
    if (sweepQueued) return;
    sweepQueued = true;
    void yieldMacrotask().then(sweep);
  };

  const take = (
    preset: SmplrPreset,
    sample: string,
    held: Set<Entry> | null,
  ): Promise<AudioBuffer | undefined> => {
    const key = sampleKey(preset, sample);
    let entry = entries.get(key);
    if (!entry) {
      const one: SmplrPreset = {
        samples: preset.samples,
        groups: [{ regions: [{ sample }] }],
      };
      const created: Entry = {
        buffer: smplrLoader()
          .then((loader) => loader.load(one))
          .then((buffers) => buffers.get(sample)),
        holders: 0,
      };
      // Bookkeeping only: the buffer promise itself (rejection included) is
      // what every caller awaits.
      created.buffer.then(
        (buffer) => {
          if (!buffer) forget(key, created);
        },
        () => forget(key, created),
      );
      entries.set(key, created);
      entry = created;
    }
    if (!held) queueSweep();
    else if (!held.has(entry)) {
      held.add(entry);
      entry.holders++;
    }
    return entry.buffer;
  };

  const loader = (lifetime: AbortSignal): SampleLoader => {
    const held = new Set<Entry>();
    let claimed = !lifetime.aborted;
    if (claimed) claims++;
    const unclaim = () => {
      if (!claimed) return;
      claimed = false;
      claims--;
      queueSweep();
    };
    const release = () => {
      unclaim();
      for (const entry of held) entry.holders--;
      held.clear();
      queueSweep();
    };
    lifetime.addEventListener("abort", release, { once: true });

    const load = (
      preset: SmplrPreset,
      onProgressOrOptions?:
        SampleLoaderLoadOptions | ((loaded: number, total: number) => void),
    ): Promise<Map<string, AudioBuffer>> => {
      // smplr still accepts a bare progress callback as the second argument
      // (deprecated in favour of the options object).
      const options =
        typeof onProgressOrOptions === "function"
          ? { onProgress: onProgressOrOptions }
          : onProgressOrOptions;
      if (options?.buffers) {
        unclaim();
        return smplrLoader().then((loader) => loader.load(preset, options));
      }

      // A load after the lifetime ended still answers, but holds nothing:
      // nobody would ever let go of it.
      const holder = lifetime.aborted ? null : held;
      const names = sampleNames(preset);
      // Every sample is held as of this line, so the claim ends here.
      const taken = names.map(
        (name) => [name, take(preset, name, holder)] as const,
      );
      unclaim();
      let done = 0;
      return Promise.all(
        taken.map(async ([name, pending]) => {
          const buffer = await pending;
          done++;
          options?.onProgress?.(done, names.length);
          return [name, buffer] as const;
        }),
      ).then((loaded) => {
        const buffers = new Map<string, AudioBuffer>();
        // smplr's loader skips a sample whose fetch failed (it warns), so a
        // missing buffer is left out here exactly as smplr itself would.
        for (const [name, buffer] of loaded) {
          if (buffer) buffers.set(name, buffer);
        }
        return buffers;
      });
    };
    return { load };
  };

  return {
    loader,
    get size() {
      return entries.size;
    },
  };
}

/** The distinct sample names a preset's regions reference. */
function sampleNames(preset: SmplrPreset): string[] {
  const names = new Set<string>();
  for (const group of preset.groups) {
    for (const region of group.regions) names.add(region.sample);
  }
  return [...names];
}

/**
 * Identifies the file one sample name resolves to: the base, the format
 * candidates and the name's path override. Two loads with the same key fetch
 * and decode the same file.
 */
function sampleKey(preset: SmplrPreset, sample: string): string {
  return JSON.stringify([
    preset.samples.baseUrl,
    preset.samples.formats,
    preset.samples.map?.[sample] ?? sample,
  ]);
}

/**
 * smplr's `notesToLoad` for a voice range: the regions covering its pitches
 * (every key for `"any"`) in the velocity layers its velocities strike.
 */
export function notesToLoad(range: VoiceRange): NotesToLoad {
  const [low, high] = range.velocities;
  return {
    ...(range.pitches === "any" ? {} : { notes: [...range.pitches] }),
    velocityRange: [low, high],
  };
}
