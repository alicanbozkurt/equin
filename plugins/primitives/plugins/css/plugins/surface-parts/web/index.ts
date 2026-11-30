import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  Part,
  type PaneLayout,
  type PartBars,
  type PartCalloutProps,
  type PartCardProps,
  type PartDisclosureProps,
  type PartFact,
  type PartFactsProps,
  type PartFullProps,
  type PartOptionProps,
  type PartPaneProps,
  type PartPanelProps,
  type PartRowProps,
  type PartRowsProps,
  type PartSectionProps,
  type PartStateProps,
  type PartStripProps,
  type PartTimelineItem,
  type PartTimelineProps,
} from "./internal/parts";

export default {
  description:
    "No app uses it yet (research/2026-11-27-global-surface-parts.md): the closed list of surfaces and content parts, none of which can state an inset. Surfaces — Part.Pane (a pane's body: toolbar, footer, layout flow | reading | fill), Part.Panel (popover, menu, dialog, sidebar: header, toolbar, footer), Part.Card (title, actions, collapsible, media, toolbar, footer) — own their bars and their body's three edges (edge, fill, text). Content parts — Part.Section, Rows, Row, Disclosure, Facts, Rule, Full, Strip, State, Callout, Option, Timeline — each sit on one edge, take no className and no padding prop, and nest without adding an inset. The body pads to text; a part on fill or edge steps out by the region's own distance, which every padding utility and scroller resets.",
  contributions: [],
} satisfies PluginDefinition;
