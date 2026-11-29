import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ConfigV2 } from "@plugins/config_v2/server";
import { browserEngineConfig } from "../core";

export default {
  description:
    "Registers the browser engine's settings (Keep the browser engine running) for Settings → Config; main's backend reads them in the machine half.",
  contributions: [ConfigV2.Register({ descriptor: browserEngineConfig })],
} satisfies ServerPluginDefinition;
