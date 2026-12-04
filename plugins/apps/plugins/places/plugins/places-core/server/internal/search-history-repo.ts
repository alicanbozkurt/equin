import { and, desc, eq, ne, notInArray } from "drizzle-orm";
import { db, writeAtomically } from "@plugins/database/server";
import { HttpError } from "@plugins/infra/plugins/endpoints/server";
import {
  PLACE_SEARCH_HISTORY_KEPT,
  placeSearchHistoryIdKind,
  type RecordPlaceSearchBody,
} from "../../core";
import { _placeSearchHistory } from "./tables";

/**
 * A Google place opened from a search: its entry is created, or — opened
 * before — moved to the top with the query that found it this time. Past
 * {@link PLACE_SEARCH_HISTORY_KEPT} entries the oldest go in the same
 * statement, so the table never outgrows what the panel can list. Both arms
 * see the table as it was before: the trim keeps the newest KEPT − 1 OTHER
 * places, and never touches the one the upsert writes.
 */
export async function recordPlaceSearch({
  query,
  candidate,
}: RecordPlaceSearchBody): Promise<void> {
  const now = new Date();
  const others = ne(_placeSearchHistory.googlePlaceId, candidate.placeId);
  const kept = db
    .select({ id: _placeSearchHistory.id })
    .from(_placeSearchHistory)
    .where(others)
    .orderBy(desc(_placeSearchHistory.openedAt))
    .limit(PLACE_SEARCH_HISTORY_KEPT - 1);
  await writeAtomically(db, [
    db
      .insert(_placeSearchHistory)
      .values({
        id: placeSearchHistoryIdKind.mint(),
        googlePlaceId: candidate.placeId,
        query,
        candidate,
        openedAt: now,
      })
      .onConflictDoUpdate({
        target: _placeSearchHistory.googlePlaceId,
        set: { query, candidate, openedAt: now },
      }),
    db
      .delete(_placeSearchHistory)
      .where(and(others, notInArray(_placeSearchHistory.id, kept))),
  ]);
}

export async function deletePlaceSearch(id: string): Promise<void> {
  const gone = await db
    .delete(_placeSearchHistory)
    .where(eq(_placeSearchHistory.id, placeSearchHistoryIdKind.key(id)))
    .returning({ id: _placeSearchHistory.id });
  if (gone.length === 0) {
    throw new HttpError(404, `Unknown search history entry: ${id}`);
  }
}
