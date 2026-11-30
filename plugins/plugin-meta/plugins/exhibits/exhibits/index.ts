import { appExhibit } from "../core";

// App exhibits: a DataView needs the live app (its view types are slot
// contributions, its views a config). Both stand this plugin's own list of
// exhibits — an unmigrated DataView — in surface parts
// (primitives/css/surface-parts).
export default [
  appExhibit({
    id: "exhibits/recipe-record-list",
    label: "Recipe · record list pane: fill + DataView",
    widths: [480, 900],
    load: () => import("./internal/recipe-record-list"),
  }),
  appExhibit({
    id: "exhibits/in-surface-parts",
    label: "DataView and Loading in surface parts, on text and on edge",
    widths: [640],
    load: () => import("./internal/in-surface-parts"),
  }),
];
