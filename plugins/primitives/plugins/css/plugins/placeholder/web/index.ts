import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  ErrorMarkButton,
  ErrorMarkGlyph,
  Placeholder,
} from "./internal/placeholder";
export type {
  PlaceholderAction,
  PlaceholderProps,
} from "./internal/placeholder";

export default {
  description:
    "Muted text placeholder for loading, empty, and error states. Props: children, tone (muted | error), and for an error its action (Retry…, drawn by the placeholder). An error is one rail cell in an app sidebar's icon rail: the error mark, its words for a screen reader, its action the mark. Declares only block padding: its inline edge is the region's (on the rows' text edge in a row host), so a spot with nothing padding it needs an owner, never an inset on the Placeholder.",
  contributions: [],
} satisfies PluginDefinition;
