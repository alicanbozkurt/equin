import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { IdKinds } from "@plugins/ids/web";
import { placeIdKind, placeSearchHistoryIdKind, placeTagIdKind } from "../core";

export {
  usePlaces,
  usePlaceRow,
  usePlaceTags,
  usePlaceSearch,
  useSavePlace,
  useCreateCustomPlace,
  useUpdatePlace,
  useDeletePlace,
  useRegeneratePlaceIcon,
  usePlaceSearchHistory,
  useRecordPlaceSearch,
  useDeletePlaceSearch,
} from "./internal/hooks";

export default {
  description:
    "Contract layer for the Places app, web half: the live places and tag-tree hooks, the Google Places search read, the search history (read, record, remove), and the place mutations (tag writes are the tag-tree engine's, on placeTagTree).",
  contributions: [
    IdKinds.Kind({ kind: placeIdKind }),
    IdKinds.Kind({ kind: placeTagIdKind }),
    IdKinds.Kind({ kind: placeSearchHistoryIdKind }),
  ],
} satisfies PluginDefinition;
