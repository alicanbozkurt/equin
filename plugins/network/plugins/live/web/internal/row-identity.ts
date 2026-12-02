import { dateAwareReplaceEqualDeep } from "@plugins/network/plugins/live/plugins/live-state/web";

/**
 * Each row a paged read served, by id — what the next assembly shares against.
 * A plain box rather than a ref: it is written during render, and reading a
 * stale one (a render React discarded) is still correct, since a row is only
 * ever replaced by one deeply equal to it.
 */
export interface RowIdentity<Row> {
  byId: Map<string, Row>;
}

export function newRowIdentity<Row>(): RowIdentity<Row> {
  return { byId: new Map() };
}

/**
 * The rows, each kept as the object the read served last under its id when
 * it is deeply equal to it (structurally shared when only part of it moved).
 *
 * A page split or merge mints NEW tuples, whose rows are parsed afresh: the
 * rows already on screen would come back as new objects with nothing changed,
 * and every memoized row under a consumer re-render on each page landing
 * (a transcript loading older events re-rendered every drawn row, a cost
 * growing with the rows held). A row object the read already served is kept
 * as is, so only rows that arrived through another tuple are compared.
 */
export function keepRowIdentity<Row>(
  identity: RowIdentity<Row>,
  ids: readonly string[],
  rows: readonly Row[],
): Row[] {
  const byId = new Map<string, Row>();
  const out = rows.map((row, i) => {
    const id = ids[i]!;
    const prev = identity.byId.get(id);
    const kept =
      prev === undefined || prev === row
        ? row
        : (dateAwareReplaceEqualDeep(prev, row) as Row);
    byId.set(id, kept);
    return kept;
  });
  identity.byId = byId;
  return out;
}
