import {
  isTagUnder,
  parseTagPath,
  tagPath,
  TagNameSchema,
  type NamedTagNode,
} from "@plugins/tag-tree/plugins/engine/core";
import type { TagPickerWrites } from "./types";

/**
 * What a name typed in place (a rename, or a new tag's draft row) asks for.
 * The text is a path, the way Gmail writes a nested label: "yy / xxx" names
 * the tag "xxx" and puts it under "yy" — under the tag's own parent, made
 * there if missing, an existing one reused. A plain name is just the name.
 *
 * - `none`: nothing to do (blank, or a rename to the text it already has —
 *   even a legacy name holding a "/", which is never re-read as a path).
 * - `invalid`: what the backend would refuse, said in the field before any
 *   write — `reason` in the user's words.
 * - `ok`: the tag's name, the existing tag it lands under (`parentId`, null:
 *   a root) and the levels to make under that first (`create`, outermost
 *   first). `hint` says where it lands when that is not where it is.
 */
export type NameEntry =
  | { kind: "none" }
  | { kind: "invalid"; reason: string }
  | {
      kind: "ok";
      name: string;
      parentId: string | null;
      create: readonly string[];
      /** A rename that changes the tag's parent (a new tag: always false). */
      moves: boolean;
      hint: string | null;
    };

/**
 * Plans a typed name. `renaming`: the tag being renamed (its own parent is
 * where a path starts); else a new tag under `parentId` (null: a root).
 */
export function planNameEntry(
  text: string,
  {
    tags,
    renaming,
    parentId,
    noun,
  }: {
    tags: readonly NamedTagNode[];
    renaming: NamedTagNode | null;
    parentId: string | null;
    noun: string;
  },
): NameEntry {
  if (renaming !== null && text.trim() === renaming.name) {
    return { kind: "none" };
  }
  const segments = parseTagPath(text);
  const name = segments.at(-1);
  if (name === undefined) return { kind: "none" };
  for (const s of segments) {
    const parsed = TagNameSchema.safeParse(s);
    if (!parsed.success) {
      return {
        kind: "invalid",
        reason: parsed.error.issues[0]?.message ?? "not a name",
      };
    }
  }
  const ids = new Set(tags.map((t) => t.id));
  // A tag whose parent is not in the tree is listed as a root.
  const parentOf = (t: NamedTagNode) =>
    t.parentId !== null && ids.has(t.parentId) ? t.parentId : null;
  const childNamed = (under: string | null, n: string) =>
    tags.find(
      (t) => parentOf(t) === under && t.name.toLowerCase() === n.toLowerCase(),
    );

  // Walk the typed levels by id from the parent: the deepest existing one,
  // and the names past it to make.
  const prefix = segments.slice(0, -1);
  // Where the walk starts: the parent as the tree lists it (an orphan's
  // missing parent is the root).
  const start = parentId !== null && ids.has(parentId) ? parentId : null;
  let at = start;
  let made = 0;
  for (const level of prefix) {
    const child = childNamed(at, level);
    if (child === undefined) break;
    if (renaming !== null && isTagUnder(child.id, renaming.id, tags)) {
      return { kind: "invalid", reason: `A ${noun} can't go inside itself` };
    }
    at = child.id;
    made++;
  }
  const create = prefix.slice(made);
  const base = start === null ? [] : tagPath(start, tags).map((t) => t.name);
  const where = [...base, ...prefix].join(" / ");
  const place = where === "" ? "at the top level" : `in ${where}`;
  const takenUnder = (under: string | null, n: string) => {
    const t = childNamed(under, n);
    return t !== undefined && t.id !== renaming?.id;
  };

  if (create.length === 0 && takenUnder(at, name)) {
    return { kind: "invalid", reason: `“${name}” already exists ${place}` };
  }
  // A rename lands first where the tag is (then the move): its new name must
  // be free there too.
  if (
    renaming !== null &&
    (create.length > 0 || at !== start) &&
    name !== renaming.name &&
    takenUnder(start, name)
  ) {
    return {
      kind: "invalid",
      reason: `“${name}” is taken where it is now: rename it in two steps`,
    };
  }

  const hint =
    prefix.length === 0
      ? null
      : create.length === 0
        ? `Goes in ${where}`
        : `Goes in ${where} — creates ${create.join(" / ")}`;
  const moves = renaming !== null && (create.length > 0 || at !== start);
  return { kind: "ok", name, parentId: at, create, moves, hint };
}

/** The tag a name entry lands under: its missing levels made, one under the next. */
async function destParent(
  entry: Extract<NameEntry, { kind: "ok" }>,
  writes: TagPickerWrites,
): Promise<string | null> {
  let at = entry.parentId;
  for (const name of entry.create) {
    at = (await writes.create({ name, parentId: at })).id;
  }
  return at;
}

/**
 * Renames `tag` as planned: its new parent made if missing, then its name
 * changed where it is, then the move (a backend may refuse to move a tag
 * whose old name it cannot nest — Gmail, a legacy "a/b" — but not the
 * renamed one).
 */
export async function applyRename(
  tag: NamedTagNode,
  entry: Extract<NameEntry, { kind: "ok" }>,
  writes: TagPickerWrites,
): Promise<void> {
  const parentId = await destParent(entry, writes);
  if (entry.name !== tag.name) {
    await writes.update(tag.id, { name: entry.name });
  }
  if (entry.moves) {
    await writes.move(tag.id, { parentId, targetId: null, zone: "after" });
  }
}

/** Creates the new tag as planned: under its parent, made first if missing. */
export async function applyCreate(
  entry: Extract<NameEntry, { kind: "ok" }>,
  writes: TagPickerWrites,
): Promise<void> {
  const parentId = await destParent(entry, writes);
  await writes.create({ name: entry.name, parentId });
}
