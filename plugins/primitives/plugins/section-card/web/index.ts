import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  SectionCard,
  type SectionCardProps,
  type SectionCardVariant,
} from "./internal/section-card";

export default {
  description:
    "Titled collapsible card primitive. variant card (default) draws a surface-parts Part.Card: its head is the fold trigger (chevron, icon, title, header actions), its body is unmounted while collapsed, its open state is held here and kept across reloads; its distances, radius and fills are the surface-parts token group's, so an app's theme owns the look. variant inspector is a flat section closed by a rule, its chevron at the row's far end (Sonata's inspector), not a card. The sanctioned home for the 'card whose title expands it' shape, so a stack of such cards is uniform by construction.",
  contributions: [],
} satisfies PluginDefinition;
