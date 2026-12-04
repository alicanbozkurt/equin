import { z } from "zod";
import { defineIdKind, idKindField, type IdOf } from "@plugins/ids/core";
import type { FieldsRecord } from "@plugins/fields/core";
import { textField } from "@plugins/fields/plugins/text/plugins/config/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import { jsonField } from "@plugins/fields/plugins/json/plugins/config/core";
import { entityRef } from "@plugins/infra/plugins/entities/core";
import {
  liveCollection,
  type LiveRowsCollection,
} from "@plugins/network/plugins/live/core";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";
import { PlaceCandidateSchema } from "@plugins/integrations/plugins/google-maps/plugins/places-api/core";

// The search history: the Google places you OPENED from a search (their card,
// from the panel or their ghost pin) — not what you typed. A query you opened
// nothing from is abandoned (a typo, a refined word) and leaves no trace; a
// saved place opened from search is not recorded either: it is on the map and
// comes back from two letters of its name. A Google place you looked at and
// did not save is the one thing nothing else brings back.

/** A search history entry (`place_search_history.id`). */
export const placeSearchHistoryIdKind = defineIdKind({
  prefix: "psh",
  label: "Place search",
});
export type PlaceSearchHistoryId = IdOf<typeof placeSearchHistoryIdKind>;

/** How many entries are kept: opening one past it drops the oldest. */
export const PLACE_SEARCH_HISTORY_KEPT = 50;

export const placeSearchHistoryFields = {
  id: idKindField(placeSearchHistoryIdKind),
  /** Unique: opening the same place again moves its entry to the top. */
  googlePlaceId: textField(),
  /** The query the place was found by — shown as "from “…”", never an entry of its own. */
  query: textField({ label: "Query" }),
  /** Google's hit as it was opened: what its card is drawn from again. */
  candidate: jsonField({ schema: PlaceCandidateSchema }),
  openedAt: dateField({ label: "Opened" }),
} satisfies FieldsRecord;

export const placeSearchHistoryEntityRef = entityRef(
  "place_search_history",
  placeSearchHistoryFields,
);

/**
 * The search history, live, newest first — a window (the panel reads the
 * latest few). The table holds at most {@link PLACE_SEARCH_HISTORY_KEPT}.
 */
export const placeSearchHistory = liveCollection("places.search-history", {
  from: placeSearchHistoryEntityRef,
  pick: ["openedAt"],
  carry: { pick: ["id", "googlePlaceId", "query", "candidate"] },
  id: "id",
  sortable: ["openedAt"],
  default: { orderBy: [["openedAt", "desc"]], limit: 10 },
  maxLimit: PLACE_SEARCH_HISTORY_KEPT,
});

export type PlaceSearchHistoryEntry =
  typeof placeSearchHistory extends LiveRowsCollection<infer R> ? R : never;

export const RecordPlaceSearchBodySchema = z.object({
  query: z.string().trim().min(1),
  candidate: PlaceCandidateSchema,
});
export type RecordPlaceSearchBody = z.infer<typeof RecordPlaceSearchBodySchema>;

/** A Google place opened from a search: its entry, created or moved to the top. */
export const recordPlaceSearch = defineEndpoint({
  route: "POST /api/places/search-history",
  body: RecordPlaceSearchBodySchema,
});

/** Remove one entry (its × in the panel). */
export const deletePlaceSearch = defineEndpoint({
  route: "DELETE /api/places/search-history/:id",
});
