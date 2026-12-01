import type { IconRef } from "@plugins/ui/plugins/icons/core";
import { defineSlot } from "@plugins/framework/plugins/web-sdk/core";
import type { AssetBase } from "@plugins/infra/plugins/endpoints/core";
import type { AssetFetch } from "@plugins/infra/plugins/endpoints/web";

/**
 * How an instrument reaches its samples: an asset base (e.g. an asset mirror's)
 * resolved over the host's transport — the page's own server on the desktop,
 * the in-browser server in a demo — or `unavailable` where nothing serves it.
 * Handed to `createVoices` by the host that owns the AudioContext
 * (`useInstrumentAssets`), so a sampler never spells a URL by hand.
 */
export type InstrumentAssets = (asset: AssetBase) => AssetFetch;

/** One note to sound, timed against the AudioContext clock (absolute seconds). */
export interface ScheduledNote {
  pitch: number; // MIDI 0-127
  velocity: number; // MIDI 0-127
  when: number; // absolute AudioContext.currentTime-based start
  duration: number; // seconds
}

/**
 * What a voice manager will be asked to sound — the notes its samples are
 * decoded for. Required by `createVoices`, so no host can build voices without
 * saying what they play.
 *
 * Why it exists: a decoded sample is uncompressed PCM held as native memory
 * (float32, stereo, at the context's rate), never in the JS heap. The whole
 * acoustic grand decodes to ~561 MB at 48 kHz and one General MIDI soundfont
 * patch (88 notes of ~3 s) to ~107 MB, so a song whose 18 tracks each decoded
 * their instrument whole held 2.7 GB in its tab while those tracks played 4 to
 * 69 distinct pitches each (report-1796145000-rqmo8a). Given the range, an
 * instrument decodes only the samples covering it.
 *
 * A note outside the range throws (`assertInVoiceRange`): sounding it would
 * play a sample that was never decoded — silence, or a far neighbour
 * pitch-shifted — so a stale range is a bug to see, not a sound to guess.
 */
export interface VoiceRange {
  /**
   * The MIDI pitches the voices sound: exactly these (a track's notes), or
   * `"any"` for a keyboard played by hand, whose key is only known when struck.
   */
  readonly pitches: readonly number[] | "any";
  /** The lowest and highest MIDI velocity (1–127) the voices are struck at. */
  readonly velocities: readonly [low: number, high: number];
}

/** Throws when a note falls outside the range its voices were built for. */
export function assertInVoiceRange(
  range: VoiceRange,
  pitch: number,
  velocity: number,
): void {
  const [low, high] = range.velocities;
  const pitchOk = range.pitches === "any" || range.pitches.includes(pitch);
  if (pitchOk && velocity >= low && velocity <= high) return;
  throw new Error(
    `Instrument voices built for ${describeVoiceRange(range)} were asked to sound pitch ${pitch} at velocity ${velocity}: its samples were not decoded`,
  );
}

function describeVoiceRange(range: VoiceRange): string {
  const pitches =
    range.pitches === "any"
      ? "any pitch"
      : `pitches [${range.pitches.join(", ")}]`;
  return `${pitches} at velocities ${range.velocities[0]}–${range.velocities[1]}`;
}

/** A live, audio-context-bound voice manager produced by an Instrument. */
export interface InstrumentVoices {
  loaded: Promise<void>; // resolves when samples are ready to sound
  schedule(note: ScheduledNote): void;
  allOff(): void; // cancel everything scheduled/sounding (stop/seek)
  dispose(): void; // release audio resources
  /** Live, interactive note-on for hand-played keys: starts a sustaining voice
   *  immediately (no scheduled when/duration) and returns a note-off fn that
   *  releases it. Optional — instruments that cannot sustain on demand omit it. */
  play?(pitch: number, velocity: number): () => void;
}

/**
 * The Sonata audio Instrument axis — an audio contract, not an app-shell
 * extension point. A host with an `AudioContext` (the Sonata player, or the
 * website's app-gallery vignette) consumes it without importing the Sonata app
 * shell. Kept as a namespace object because the slots facet derives `groupName`
 * from the top-level export key.
 */
export const SonataAudio = {
  // INSTRUMENTS — contribute a voice manager bound to a Web Audio AudioContext.
  // The optional fields below are generic metadata consumed only through the
  // collection API (`useContributions`) — never by naming a contributor: they
  // let a per-track resolver auto-map a track's MIDI program to a timbre, group
  // the picker, and pick a fallback. A timbre that opts out simply omits them.
  Instrument: defineSlot<{
    id: string;
    label: string;
    icon?: IconRef;
    /** GM program (0-127) this timbre represents — the auto-map key. */
    gmProgram?: number;
    /** Picker grouping label (e.g. the GM family). */
    group?: string;
    /** Fallback timbre for tracks with no program/override (exactly one). */
    default?: boolean;
    /**
     * Create a voice manager bound to `ctx`, routed into `destination`, loading
     * through `assets` only the samples `range` needs. A sample source `assets`
     * answers `unavailable` for rejects `loaded` with its message.
     */
    createVoices: (
      ctx: BaseAudioContext,
      destination: AudioNode,
      assets: InstrumentAssets,
      range: VoiceRange,
    ) => InstrumentVoices;
  }>({ docLabel: (p) => p.label }),
};
