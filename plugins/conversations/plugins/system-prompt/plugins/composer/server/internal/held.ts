import type { HeldSection } from "@plugins/conversations/plugins/system-prompt/core";
import { sha256Hex } from "@plugins/packages/plugins/string-hash/core";

/**
 * Which version of each system-prompt section an agent follows, as pure
 * decisions over the `held` record (`conversations_ext_system_prompt.held`).
 *
 * An agent gets a section two ways: its system prompt, rendered at each spawn
 * of its process, and a change notice typed into the conversation, which says
 * it replaces the system prompt's section of the same id. A notice outlives
 * the process (a restart keeps the conversation) and is folded away by a
 * compaction. So the agent follows the latest notice still in its context, or
 * else its system prompt — and a version it already follows is never sent
 * again.
 */

/** A section's version when it renders nothing. */
export const ABSENT = "absent";

/**
 * The version of a section an agent got before versions were recorded: equal
 * to no rendered one, so the next delivery that looks sends it.
 */
export const UNKNOWN = "unknown";

/** What a decision needs of a section. */
export interface SectionFacts {
  id: string;
  label: string;
  /**
   * Written from prompts (`render`): a notice of it holds until a newer
   * version arrives. A `listing` is data the agent reads as of when it was
   * sent (the task tree, restated by every `add_task` digest), so a fresh one
   * in a restart's system prompt is never stale against an older notice.
   */
  prompted: boolean;
  followsMandate: boolean;
}

/** A section as rendered now: its wrapped text, `null` when it says nothing. */
export interface RenderedSection {
  section: SectionFacts;
  wrapped: string | null;
}

/** A section's version: a hash of its wrapped text, or {@link ABSENT}. */
export function versionOf(wrapped: string | null): string {
  return wrapped === null ? ABSENT : sha256Hex(wrapped);
}

/** The version of a section the agent follows: its latest notice's, else its
 * system prompt's; {@link UNKNOWN} when nothing was recorded. */
export function followed(entry: HeldSection | undefined): string {
  if (entry === undefined) return UNKNOWN;
  return entry.noticed ?? entry.spawned;
}

/**
 * The record a spawn writes: each section's new system-prompt version, and
 * the notice still in the conversation, kept — it outlives the process. `stale`
 * when the agent would follow such a notice over a system prompt that carries
 * another version: the current one must be sent as a notice too.
 *
 * `previous` is the row before this spawn (`undefined`: the first). A row
 * composed before versions were recorded (sections, no `held`) may hold a
 * notice of any section a notice ever carried — one that follows the mandate —
 * at a version nobody knows.
 */
export function heldAtSpawn(
  rendered: readonly RenderedSection[],
  previous:
    | { sections: readonly unknown[]; held: Record<string, HeldSection> }
    | undefined,
): { held: Record<string, HeldSection>; stale: boolean } {
  const legacy =
    previous !== undefined &&
    previous.sections.length > 0 &&
    Object.keys(previous.held).length === 0;
  const held: Record<string, HeldSection> = {};
  let stale = false;
  for (const { section, wrapped } of rendered) {
    const noticed = !section.prompted
      ? null
      : (previous?.held[section.id]?.noticed ??
        (legacy && section.followsMandate ? UNKNOWN : null));
    const spawned = versionOf(wrapped);
    held[section.id] = { spawned, noticed };
    if (noticed !== null && noticed !== spawned) stale = true;
  }
  return { held, stale };
}

/** One section, as a change notice re-sends it to a running agent. */
export type SectionRefresh =
  /** What it says now, wrapped as in the system prompt (`<equin-context>`). */
  | { kind: "current"; id: string; label: string; text: string }
  /** The agent follows a version of it, and it now renders nothing: drop it. */
  | { kind: "withdrawn"; id: string; label: string };

/**
 * What a notice carries, from the sections rendered now: what each says, or
 * that one the agent follows no longer applies. A section empty both for the
 * agent and now is left out; with `onlyChanged`, so is one the agent already
 * follows at its current version. `sent` is each prompted section's version
 * the notice hands over — what to record once it was typed.
 *
 * `spawnedIds` (the last spawn's parts) says whether an agent with no record
 * of a section had it, to name it withdrawn.
 */
export function owedSections(
  rendered: readonly RenderedSection[],
  held: Record<string, HeldSection>,
  spawnedIds: ReadonlySet<string>,
  opts: { onlyChanged: boolean },
): { sections: SectionRefresh[]; sent: Record<string, string> } {
  const sections: SectionRefresh[] = [];
  const sent: Record<string, string> = {};
  for (const { section, wrapped } of rendered) {
    const { id, label } = section;
    const version = versionOf(wrapped);
    const has = followed(held[id]);
    if (opts.onlyChanged && version === has) continue;
    if (wrapped !== null)
      sections.push({ kind: "current", id, label, text: wrapped });
    else if (has === UNKNOWN ? spawnedIds.has(id) : has !== ABSENT)
      sections.push({ kind: "withdrawn", id, label });
    else continue;
    if (section.prompted) sent[id] = version;
  }
  return { sections, sent };
}

/** The record once a notice carrying `sent` was typed. */
export function heldAfterNotice(
  held: Record<string, HeldSection>,
  sent: Record<string, string>,
): Record<string, HeldSection> {
  const next = { ...held };
  for (const [id, version] of Object.entries(sent))
    next[id] = { spawned: held[id]?.spawned ?? UNKNOWN, noticed: version };
  return next;
}

/** The record once a compaction folded every notice away. */
export function heldAfterCompaction(
  held: Record<string, HeldSection>,
): Record<string, HeldSection> {
  const next: Record<string, HeldSection> = {};
  for (const [id, entry] of Object.entries(held))
    next[id] = { spawned: entry.spawned, noticed: null };
  return next;
}
