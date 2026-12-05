import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  Part,
  type CardLayout,
  type CardMaxHeight,
  type PaneLayout,
  type PanelLayout,
  type PanelSkin,
  type PartBars,
  type PartCalloutProps,
  type PartCardProps,
  type PartDisclosureProps,
  type PartFact,
  type PartFactsProps,
  type PartFoldState,
  type PartFullProps,
  type PartGroupProps,
  type PartHeadProps,
  type PartOptionProps,
  type PartPaneProps,
  type PartPanelProps,
  type PartPinnedProps,
  type PartRowProps,
  type PartRowsProps,
  type PartSectionProps,
  type PartStandInProps,
  type PartStateProps,
  type PartStripProps,
  type PartTimelineItem,
  type PartTimelineProps,
} from "./internal/parts";

export default {
  description:
    "The closed list of surfaces and content parts, none of which can state an inset or a vertical distance (research/2026-11-27-global-surface-parts.md). Surfaces — Part.Pane (a pane's body, rendered by PaneChrome's layout prop: toolbar, footer, overlay, layout flow | reading | wide | page | fill), Part.Panel (popover, menu, dialog, sidebar, floating card: header, toolbar, media, footer, skin menu | card, layout flow | fill), Part.Card (a head, media, toolbar, footer, layout flow | fill, maxHeight; a card in a card is a well) — own their bars and their body's three edges (edge, fill, text). A bar wraps, holds block parts on lines of their own and keeps to a reading pane's column. Content parts — Part.Head (a lead beside a title line and meta lines), Section, Group, Pinned (the band that pins), Rows, Row, Disclosure, Facts, Rule, Full, Strip, State, StandIn (a state in place of a pane's whole body), Callout, Option, Timeline — each sit on one edge, take no className and no padding prop, and nest without adding an inset. The body pads to text; a part on fill or edge steps out by the region's own distance, which every padding utility and scroller resets. Rhythm is two steps per surface (between a body's blocks, inside a group), never a prop.",
  contributions: [],
} satisfies PluginDefinition;
