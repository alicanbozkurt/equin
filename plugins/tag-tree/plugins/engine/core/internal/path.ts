// A typed tag path ("app / website / homepage"): how the picker previews
// "Create a / b / c" and how the server's createPath walks the tree. One
// implementation for both, so the preview names exactly what the server makes.

import { z } from "zod";
import { flattenTagTree, type NamedTagNode } from "./tree";

/** What separates a typed path's levels: "app / website" is website under app. */
export const TAG_PATH_SEPARATOR = "/";

/**
 * One tag's own name — the ONE rule every tag tree's writes and the picker's
 * name fields share: trimmed, not blank, and no {@link TAG_PATH_SEPARATOR}
 * (a "/" says "nest under", so a name holding one could never be found by its
 * path). A typed "a / b" is a path: the picker splits it (`parseTagPath`),
 * nests the tag under "a" and names it "b" — never sends it as one name.
 */
export const TagNameSchema = z
  .string()
  .trim()
  .min(1)
  .refine(
    (n) => !n.includes(TAG_PATH_SEPARATOR),
    `a name may not contain ${TAG_PATH_SEPARATOR} — it separates a path's levels`,
  );

/** The segments of a typed path: split on "/", each trimmed, empties dropped. */
export function parseTagPath(input: string): string[] {
  return input
    .split(TAG_PATH_SEPARATOR)
    .map((s) => s.trim())
    .filter((s) => s !== "");
}

/** One segment of {@link resolveTagPath}: the existing tag it names, or `null` — to create. */
export interface ResolvedTagSegment {
  readonly name: string;
  readonly tagId: string | null;
}

/**
 * Walks `segments` from the root: each names a child of the previous one
 * (case-insensitive, the first in rank order on a tie). A segment no child
 * matches is `null` — to create — and so is every one after it.
 */
export function resolveTagPath(
  segments: readonly string[],
  tags: readonly NamedTagNode[],
): ResolvedTagSegment[] {
  // Flatten order lists siblings in rank order and treats an orphan as a root,
  // so the children of a parent here are exactly the tree's.
  const childrenOf = new Map<string | null, NamedTagNode[]>();
  const ids = new Set(tags.map((t) => t.id));
  for (const { tag } of flattenTagTree(tags)) {
    const parent =
      tag.parentId !== null && ids.has(tag.parentId) ? tag.parentId : null;
    const list = childrenOf.get(parent) ?? [];
    list.push(tag);
    childrenOf.set(parent, list);
  }
  const out: ResolvedTagSegment[] = [];
  let parentId: string | null = null;
  let missing = false;
  for (const name of segments) {
    const lower = name.toLowerCase();
    const match: NamedTagNode | undefined = missing
      ? undefined
      : (childrenOf.get(parentId) ?? []).find(
          (t) => t.name.toLowerCase() === lower,
        );
    if (match === undefined) {
      missing = true;
      out.push({ name, tagId: null });
    } else {
      parentId = match.id;
      out.push({ name, tagId: match.id });
    }
  }
  return out;
}
