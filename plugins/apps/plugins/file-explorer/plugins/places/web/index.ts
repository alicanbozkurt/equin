import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { FileExplorer } from "@plugins/apps/plugins/file-explorer/plugins/shell/web";
import { FileBrowserSlots } from "@plugins/apps/plugins/file-explorer/plugins/browser/web";
import { ConfigV2 } from "@plugins/config_v2/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { PlacesRail, PlacesSidebar } from "./components/places-sidebar";
import { StorageMeter, StorageRing } from "./components/storage-meter";
import {
  AddToFavoritesAction,
  RemoveFavoriteAction,
} from "./components/favorite-actions";
import { placeContributions } from "./internal/places";
import { PlacesSlots } from "./slots";
import { placesConfig } from "../shared/config";

export default {
  description:
    "The file explorer's Places sidebar: the places of every FileExplorer.Places source (its own: Home — of every file system this host serves —, Downloads, the equin checkout, the user's pinned favorites, the startup volume, Trash; each a folder of a file system) as a DataView list in Favorites / Worktrees / Locations sections with the current folder's place active, and the startup volume's storage meter at its foot. In the narrow sidebar's icon rail the places are their glyphs (by group, the active one marked, each still opening its place) and the meter a ring. Files dragged onto Favorites (FILE_LOCATIONS_MIME, any file system) are pinned there — a folder opens itself, a file its folder with the file previewed — kept in the file-explorer places config; a pin's row offers Remove from Favorites, and the browser's row ⋯ menu Add to Favorites.",
  slots: {
    "row-actions": PlacesSlots.RowActions,
  },
  contributions: [
    FileExplorer.Sidebar({
      id: "places",
      title: "Places",
      icon: symbol("folder-special"),
      component: PlacesSidebar,
      // In the icon rail: every place as its glyph, by group.
      rail: PlacesRail,
    }),
    FileExplorer.Sidebar({
      id: "storage",
      title: "Storage",
      icon: symbol("hard-drive"),
      component: StorageMeter,
      // In the icon rail: the same reading as a ring.
      rail: StorageRing,
    }),
    ...placeContributions,
    ConfigV2.WebRegister({ descriptor: placesConfig }),
    PlacesSlots.RowActions({
      id: "remove-favorite",
      component: RemoveFavoriteAction,
    }),
    FileBrowserSlots.RowActions({
      id: "add-to-favorites",
      component: AddToFavoritesAction,
    }),
  ],
} satisfies PluginDefinition;
