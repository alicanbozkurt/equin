import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ThemeEngine } from "@plugins/ui/plugins/theme-engine/web";
import { surfacePartsGroup } from "../core";

export default {
  description:
    "Surface parts token group (the distances, heights, radius and fills of Part.Pane and Part.Card; every default reproduces what real screens drew before the parts reached them). Its customizer section is the `customizer` child.",
  contributions: [
    ThemeEngine.TokenGroup({
      id: "surface-parts",
      label: "Surface parts",
      descriptor: surfacePartsGroup,
    }),
  ],
} satisfies PluginDefinition;
