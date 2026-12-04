import type { Exemptions } from "@plugins/framework/plugins/tooling/plugins/exempt/core";

// Places is built from surface parts (`primitives/css/surface-parts`): its
// feature code states no inset. What follows are its declared local parts —
// shapes the shared list lacks, each a component of its own in
// `places-map/web/parts/`, whose file says why no shared part fits.
const PARTS = "plugins/places-map/web/parts";

export default [
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/place-card-head.tsx`],
    kind: "local-part",
    part: "PlaceCardHead",
    reason:
      "The pin's head stands half on the card's hero with the name beside it: an overlap of media and body in px of the drop's own size, which no part draws.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/tinted-note.tsx`],
    kind: "local-part",
    part: "TintedNote",
    reason:
      "A washed note in an accent of the app's own (note slip, page accent, Sonnet's picks), a step tighter than Part.Callout, whose tones are the status colours only.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/fact-row.tsx`],
    kind: "local-part",
    part: "FactRow",
    reason:
      "A ruled, control-height row led by an icon, holding rich content and an action, one of which folds out a body under its text: Part.Facts has no lead or action, Part.Rows are single-line and unruled, Part.Disclosure leads with its chevron.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/photo-masonry.tsx`],
    kind: "local-part",
    part: "PhotoMasonry",
    reason:
      "Photos at their own shapes in two flowing columns: no part or layout primitive is a masonry, and a column flow has no row gap.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/media-pill.tsx`],
    kind: "local-part",
    part: "MediaPill",
    reason:
      "A caption pill lying on a photo. Leaf work whose home is Badge, which has no on-media look yet (the design doc leaves leaf work to its own tasks).",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/result-row.tsx`],
    kind: "local-part",
    part: "ResultRow",
    reason:
      "A multi-line result row (thumbnail, facts, note, Save) lit by a hover linked with its map pin and holding controls of its own: Part.Row is one line of text, Part.Option a bordered choice.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/fold-line.tsx`],
    kind: "local-part",
    part: "FoldLine",
    reason:
      "The button of a fold drawn as one rounded line outside any list of rows (the sidebar's title, an earlier answer's bordered summary): Part.Disclosure and Part.Section's fold are rows and captions of a region.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/filter-box.tsx`],
    kind: "local-part",
    part: "FilterBox",
    reason:
      "The tag filter's sunken box of chip rows, where a group of chips is a tinted drop target and a dashed pill takes a chip for a row of its own: no part is a chip group or a drop zone.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/menu-note.tsx`],
    kind: "local-part",
    part: "MenuNote",
    reason:
      "Read-only content handed to the tag picker's row menu, which is a dropdown of the menu primitive and not a part region: nothing puts a note on that menu's text edge.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/pick-bar-frame.tsx`],
    kind: "local-part",
    part: "PickBarFrame",
    reason:
      "The pick bar floats on the map and, on a phone, stands under chips whose height is only known measured: it is pushed down by that many px, an offset no part states and no ramp step holds.",
  },
  {
    rule: "surface-parts/no-spacing-in-feature",
    paths: [`${PARTS}/chip-rail.tsx`],
    kind: "local-part",
    part: "ChipRail",
    reason:
      "The phone's floating chips, drawn straight on the map under the DataView's search pill: on no surface whose text edge they could take, and under a band whose height is only known measured.",
  },
] satisfies Exemptions;
