import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ThemeCustomizer } from "@plugins/ui/plugins/theme-engine/plugins/theme-customizer/web";
import { tokenGroupMatchesSearch } from "@plugins/ui/plugins/theme-engine/core";
import { SurfacePartsTokensSection } from "./components/surface-parts-tokens-section";
import { surfacePartsGroup } from "@plugins/ui/plugins/tokens/plugins/surface-parts/core";

export default {
  description: "Customizer section for the surface parts token group.",
  contributions: [
    ThemeCustomizer.Section({
      companion: true,
      id: "surface-parts",
      label: "Surface parts",
      component: SurfacePartsTokensSection,
      // No token in this group answers the search box ⇒ no card.
      useAvailable: ({ search }) =>
        tokenGroupMatchesSearch(surfacePartsGroup, search, [
          "surface parts",
          "pane",
          "card",
        ]),
    }),
  ],
} satisfies PluginDefinition;
