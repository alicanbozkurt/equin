import type { LiveCutKey } from "./row-key";
import type { LiveKeyDirection, LivePagedKey } from "./live-value";
import type { LiveKeyCut, LiveKeyRange } from "./query-value";

// The total order a paged VALUE's items are cut in — the one Postgres gives a
// collection's window, spelled for a source with no SQL: each item's
// key is its order-key parts (exact text, or NULL) then its id. Parts compare
// by code point (the cluster's `C` collation, and the filter language's
// in-memory order), each in its declared direction, a NULL last in either
// direction (the collections' symmetric `NULLS LAST`); the id breaks a tie,
// ascending. The served half checks every loader's answer against it
// (`compile-value.ts`), and a source that holds its whole list in memory
// answers a range with `sliceRange`.

/** A full row key: the order-key parts, then the id. */
export type LiveRowKeyParts = LiveCutKey;

/**
 * `a` vs `b` (each its parts, then the id) in `order`: negative when `a` comes
 * first, 0 for the same key, positive when `b` does. Both must be
 * `order.length + 1` long.
 */
export function compareRowKeys(
  a: LiveRowKeyParts,
  b: LiveRowKeyParts,
  order: readonly LiveKeyDirection[],
): number {
  // The id is the last part, ascending (never NULL).
  return compareKeyParts(a, b, [...order, "asc"]);
}

/**
 * `a` vs `b`, part by part, each in its own direction (`dirs` — one per part,
 * so a key whose order already names the id compares
 * as given): code point order, a NULL last either way.
 */
export function compareKeyParts(
  a: LiveRowKeyParts,
  b: LiveRowKeyParts,
  dirs: readonly LiveKeyDirection[],
): number {
  for (let i = 0; i < dirs.length; i++) {
    const x = a[i] ?? null;
    const y = b[i] ?? null;
    if (x === y) continue;
    // NULLS LAST, whatever the direction.
    if (x === null) return 1;
    if (y === null) return -1;
    const c = compareCodePoints(x, y);
    return dirs[i] === "desc" ? -c : c;
  }
  return 0;
}

/** Two strings by code point — not UTF-16 code unit, which orders an astral character before U+E000–U+FFFF. */
function compareCodePoints(x: string, y: string): number {
  if (x === y) return 0;
  const xs = x[Symbol.iterator]();
  const ys = y[Symbol.iterator]();
  for (;;) {
    const a = xs.next();
    const b = ys.next();
    if (a.done) return b.done ? 0 : -1;
    if (b.done) return 1;
    if (a.value !== b.value) {
      return a.value.codePointAt(0)! < b.value.codePointAt(0)! ? -1 : 1;
    }
  }
}

/** A cut's full key: its parts, then its id. */
export function cutParts(cut: LiveKeyCut): LiveRowKeyParts {
  return [...cut.key, cut.id];
}

/** Whether a row key lies in `(after, until]`. */
export function inRange(
  key: LiveRowKeyParts,
  range: Pick<LiveKeyRange, "after" | "until">,
  order: readonly LiveKeyDirection[],
): boolean {
  return (
    (range.after === null ||
      compareRowKeys(key, cutParts(range.after), order) > 0) &&
    (range.until === null ||
      compareRowKeys(key, cutParts(range.until), order) <= 0)
  );
}

/** What `sliceRange` reads off a paged value's declaration. */
export interface PagedOrder<Item> {
  paged: { id: string; key: LivePagedKey<Item> };
}

/**
 * The answer to one page's range for a source that holds its whole list in
 * memory: `items` sorted in the declared order, then the ones in
 * `(after, until]`, at most `limit` — exactly what a paged value's loader
 * must return. `items` need not be sorted; it is not modified.
 */
export function sliceRange<Item>(
  value: PagedOrder<Item>,
  items: readonly Item[],
  range: LiveKeyRange,
): Item[] {
  const { id, key } = value.paged;
  const keyed = items.map((item) => ({
    item,
    parts: [...key.of(item), (item as Record<string, unknown>)[id] as string],
  }));
  keyed.sort((a, b) => compareRowKeys(a.parts, b.parts, key.order));
  const out: Item[] = [];
  for (const k of keyed) {
    if (out.length >= range.limit) break;
    if (inRange(k.parts, range, key.order)) out.push(k.item);
  }
  return out;
}

/**
 * Whether two items are the same value — what a page's answer is compared
 * by when a notify passes its list (`PagedChange.items`). Plain data only:
 * primitives (`Object.is`), arrays, plain objects (own enumerable keys, an
 * `undefined` property the same as a missing one, as on the wire) and
 * `Date`s. Anything else is the same only as the same object — never equal by
 * guess, so the worst a value it does not know costs is one re-read.
 */
export function sameItem(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (
    typeof a !== "object" ||
    typeof b !== "object" ||
    a === null ||
    b === null
  ) {
    return false;
  }
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) {
      if (!sameItem(a[i], b[i])) return false;
    }
    return true;
  }
  if (a instanceof Date || b instanceof Date) {
    return (
      a instanceof Date && b instanceof Date && a.getTime() === b.getTime()
    );
  }
  const plain = (o: object) => {
    const proto = Object.getPrototypeOf(o) as unknown;
    return proto === Object.prototype || proto === null;
  };
  if (Array.isArray(b) || !plain(a) || !plain(b)) return false;
  const ra = a as Record<string, unknown>;
  const rb = b as Record<string, unknown>;
  const defined = (r: Record<string, unknown>) =>
    Object.keys(r).filter((k) => r[k] !== undefined);
  const ka = defined(ra);
  if (ka.length !== defined(rb).length) return false;
  for (const k of ka) {
    if (!Object.prototype.hasOwnProperty.call(rb, k)) return false;
    if (!sameItem(ra[k], rb[k])) return false;
  }
  return true;
}
