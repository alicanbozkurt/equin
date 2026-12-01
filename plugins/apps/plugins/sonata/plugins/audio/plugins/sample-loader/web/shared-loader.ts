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

/**
 * One shared `SampleLoader` per `AudioContext`.
 *
 * Keyed WEAKLY on the context on purpose. The audio engine builds a fresh
 * `AudioContext` per mount (and React StrictMode builds two), so a module-level
 * singleton would either hand a stale loader to a new context — decoded
 * `AudioBuffer`s belong to the context that decoded them and cannot be played
 * through another one — or keep every context that ever existed alive through
 * the megabytes of samples cached inside its loader. A `WeakMap` gives each
 * context its own loader and lets the whole pair go when the context does.
 *
 * Within a context, one loader per sample SOURCE (its base path): a loader
 * fetches through the storage it was built with, and a source's storage only
 * reaches that source's files (`assetFetchOver`), so a piano and another
 * sampled instrument on one context each need their own.
 *
 * The PROMISE is cached rather than the resolved loader, so callers racing to
 * create the first loader for a context all join the one in-flight dynamic
 * import instead of each starting their own.
 */
const loaders = new WeakMap<
  BaseAudioContext,
  Map<string, Promise<SampleLoader>>
>();

/** Where an instrument's samples come from: a base path and the fetch reaching it. */
export interface SampleSource {
  /** The base the instrument's sample URLs are under. */
  readonly base: string;
  /** smplr's storage: fetches a URL under `base` over the host's transport. */
  readonly storage: Storage;
}

/**
 * The `SampleLoader` every smplr instrument built against `ctx` should be given
 * as its `loader` option.
 *
 * Why this exists: the engine builds one voice manager per TRACK, so a two-hand
 * piano score creates two `SplendidGrandPiano` instances. Left alone, each
 * builds its own private loader and fetches and decodes the entire sample set
 * for itself. smplr's loader caches decoded buffers by resolved sample URL, and
 * an instrument honours an injected one (`SmplrOptions.loader`, used verbatim in
 * place of the private one it would otherwise build), so one loader per context
 * collapses those N downloads and N decodes into one.
 */
export function sharedSampleLoader(
  ctx: BaseAudioContext,
  source: SampleSource,
): Promise<SampleLoader> {
  let bySource = loaders.get(ctx);
  if (!bySource) {
    bySource = new Map();
    loaders.set(ctx, bySource);
  }
  const existing = bySource.get(source.base);
  if (existing) return existing;

  // Renamed on destructure: smplr exports the factory and the interface it
  // produces under one name, and this module names the interface already.
  // The storage is how the samples are fetched — over the host's transport
  // (`InstrumentAssets`). Every instrument of one context is built by one host,
  // under one transport, so one source's first storage serves all its callers.
  const created = import("smplr").then(({ SampleLoader: createLoader }) =>
    withSharedLoads(createLoader(ctx, { storage: source.storage })),
  );
  bySource.set(source.base, created);
  return created;
}

/**
 * Wrap a loader so that a sample already being fetched and decoded is JOINED
 * rather than decoded a second time.
 *
 * The URL cache inside smplr's loader is a plain `Map` of decoded buffers,
 * written only after a fetch settles — there is no in-flight entry to hit. The
 * engine creates every track's channel in one reconcile pass, so two piano
 * tracks call `load()` in the same tick and both miss the empty cache. Each
 * track loads only the samples covering ITS notes (`VoiceRange`), so their
 * presets differ while their samples overlap: joining whole presets would miss
 * every such pair, and both instances would keep their own decoded copy of the
 * shared samples for good. So the join is per SAMPLE: a load is split into one
 * single-sample load per sample name, each joined onto any identical one
 * already in flight, and the results gathered back into one map.
 *
 * A load that injects pre-decoded `buffers` is passed straight through: smplr's
 * `Soundfont` decodes its samples itself and hands them in under a preset whose
 * `baseUrl` is empty and whose sample names are bare note names, so two
 * DIFFERENT soundfont patches name the same samples identically, and joining
 * them would give one patch the other's sound.
 */
export function withSharedLoads(loader: SampleLoader): SampleLoader {
  const inFlight = new Map<string, Promise<AudioBuffer | undefined>>();

  const loadOne = (
    preset: SmplrPreset,
    sample: string,
  ): Promise<AudioBuffer | undefined> => {
    const key = sampleKey(preset, sample);
    const joined = inFlight.get(key);
    if (joined) return joined;
    const one: SmplrPreset = {
      samples: preset.samples,
      groups: [{ regions: [{ sample }] }],
    };
    const buffer = loader
      .load(one)
      .then((buffers) => buffers.get(sample))
      // Dropped once settled, whichever way: on success smplr's URL cache
      // serves any later load at once, and a failure must stay retryable
      // rather than be remembered. The rejection itself reaches every joined
      // caller, whose `loaded` the engine surfaces as a load error.
      .finally(() => {
        inFlight.delete(key);
      });
    inFlight.set(key, buffer);
    return buffer;
  };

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
    if (options?.buffers) return loader.load(preset, options);

    const names = sampleNames(preset);
    let done = 0;
    return Promise.all(
      names.map(async (name) => {
        const buffer = await loadOne(preset, name);
        done++;
        options?.onProgress?.(done, names.length);
        return [name, buffer] as const;
      }),
    ).then((entries) => {
      const buffers = new Map<string, AudioBuffer>();
      // smplr's loader skips a sample whose fetch failed (it warns), so a
      // missing buffer is left out here exactly as smplr itself would.
      for (const [name, buffer] of entries) {
        if (buffer) buffers.set(name, buffer);
      }
      return buffers;
    });
  };

  return { load };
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
