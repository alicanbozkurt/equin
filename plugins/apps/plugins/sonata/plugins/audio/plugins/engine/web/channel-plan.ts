import type { VoiceRange } from "@plugins/apps/plugins/sonata/plugins/audio/plugins/instruments/web";

/**
 * The channel strips the engine should hold, as ONE string: per audible track,
 * the instrument it resolves to and the voice range its notes need (the
 * distinct pitches, the lowest and highest velocity). The range is part of the
 * plan because an instrument decodes only the samples its range covers
 * (`VoiceRange`): a track whose notes change pitch (a transposition, an edit)
 * needs other samples, so its strip is re-voiced.
 *
 * A string so the effects keyed on it fire only when the plan really changes —
 * not on a re-minted map with the same contents, not on a tempo change (the
 * note array is reference-stable across those) — and so the reconcile effect
 * reads the plan back out of it instead of depending on a churning Map.
 */
export type ChannelPlanKey = string;

/** One planned strip, read back from a {@link ChannelPlanKey}. */
export interface PlannedChannel {
  readonly instrumentId: string;
  readonly range: VoiceRange;
}

// Every id is `encodeURIComponent`-escaped, which escapes all three
// separators, so a key round-trips exactly whatever an id contains.
const ENTRY_SEP = "\n";
const FIELD_SEP = "|";
const PITCH_SEP = ",";

interface PlannedNote {
  readonly track: string;
  readonly pitch: number;
  readonly velocity: number;
}

/** The plan for `notes`, each track routed to `instrumentOf(track)` (none: no strip). */
export function channelPlanKey(
  notes: readonly PlannedNote[],
  instrumentOf: (trackId: string) => string | undefined,
): ChannelPlanKey {
  const tracks = new Map<
    string,
    { instrumentId: string; pitches: Set<number>; low: number; high: number }
  >();
  const unrouted = new Set<string>();
  for (const n of notes) {
    let t = tracks.get(n.track);
    if (!t) {
      if (unrouted.has(n.track)) continue;
      const instrumentId = instrumentOf(n.track);
      if (!instrumentId) {
        unrouted.add(n.track);
        continue;
      }
      t = {
        instrumentId,
        pitches: new Set(),
        low: n.velocity,
        high: n.velocity,
      };
      tracks.set(n.track, t);
    }
    t.pitches.add(n.pitch);
    if (n.velocity < t.low) t.low = n.velocity;
    if (n.velocity > t.high) t.high = n.velocity;
  }
  const entries: string[] = [];
  for (const [trackId, t] of tracks) {
    const pitches = [...t.pitches].sort((a, b) => a - b).join(PITCH_SEP);
    entries.push(
      [
        encodeURIComponent(trackId),
        encodeURIComponent(t.instrumentId),
        pitches,
        t.low,
        t.high,
      ].join(FIELD_SEP),
    );
  }
  return entries.sort().join(ENTRY_SEP);
}

/** The plan with no strip at all. */
export const EMPTY_CHANNEL_PLAN: ChannelPlanKey = "";

/** Read a plan back as trackId → its planned strip. */
export function parseChannelPlan(
  key: ChannelPlanKey,
): Map<string, PlannedChannel> {
  const plan = new Map<string, PlannedChannel>();
  if (key === EMPTY_CHANNEL_PLAN) return plan;
  for (const entry of key.split(ENTRY_SEP)) {
    const [track, instrument, pitches, low, high] = entry.split(FIELD_SEP);
    if (
      track === undefined ||
      instrument === undefined ||
      pitches === undefined ||
      low === undefined ||
      high === undefined
    ) {
      throw new Error(`audio engine: malformed channel plan entry ${entry}`);
    }
    plan.set(decodeURIComponent(track), {
      instrumentId: decodeURIComponent(instrument),
      range: {
        pitches: pitches.split(PITCH_SEP).map(Number),
        velocities: [Number(low), Number(high)],
      },
    });
  }
  return plan;
}

/**
 * Whether voices built for `outer` can sound every note of `inner`: its
 * pitches among outer's (or outer takes any) and its velocities within.
 */
export function rangeCovers(outer: VoiceRange, inner: VoiceRange): boolean {
  const [outerLow, outerHigh] = outer.velocities;
  const [innerLow, innerHigh] = inner.velocities;
  if (innerLow < outerLow || innerHigh > outerHigh) return false;
  if (outer.pitches === "any") return true;
  if (inner.pitches === "any") return false;
  const have = new Set(outer.pitches);
  return inner.pitches.every((p) => have.has(p));
}
