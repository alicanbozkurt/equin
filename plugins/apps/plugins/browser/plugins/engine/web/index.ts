import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ConfigV2 } from "@plugins/config_v2/web";
import { browserEngineConfig } from "../core";

export default {
  description:
    "Registers the browser engine's settings (Keep the browser engine running), so they appear in Settings → Config.",
  contributions: [ConfigV2.WebRegister({ descriptor: browserEngineConfig })],
} satisfies PluginDefinition;
