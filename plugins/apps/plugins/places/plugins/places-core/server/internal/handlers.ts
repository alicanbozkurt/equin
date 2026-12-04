import { implement } from "@plugins/infra/plugins/endpoints/server";
import {
  createCustomPlace,
  deletePlace,
  deletePlaceSearch,
  recordPlaceSearch,
  updatePlace,
} from "../../core";
import {
  deletePlaceSearch as removeSearch,
  recordPlaceSearch as recordSearch,
} from "./search-history-repo";
import {
  createCustomPlace as dropCustomPlace,
  deletePlace as removePlace,
  updatePlace as editPlace,
} from "./places-repo";

export const handleCreateCustomPlace = implement(
  createCustomPlace,
  async ({ body }) => dropCustomPlace(body),
);

export const handleUpdatePlace = implement(
  updatePlace,
  async ({ params, body }) => editPlace(params.id, body),
);

export const handleDeletePlace = implement(deletePlace, async ({ params }) => {
  await removePlace(params.id);
});

export const handleRecordPlaceSearch = implement(
  recordPlaceSearch,
  async ({ body }) => recordSearch(body),
);

export const handleDeletePlaceSearch = implement(
  deletePlaceSearch,
  async ({ params }) => removeSearch(params.id),
);
