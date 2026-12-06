import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { unusualRefusalKind } from "./internal/kind";
import {
  refusalRetentions,
  refusalTableExclusions,
} from "./internal/exclusions";
import { startRefusalWatch } from "./internal/watch";

export default {
  description:
    "The unusual-refusals watch: judges every refusal http-refusals records against this database's last 7 days and files an unusual-refusal report when a key (route, status and the kind its body names) is new or far above its normal busy hour — one report per key per episode, after a 24 h warm-up.",
  contributions: [unusualRefusalKind, ...refusalTableExclusions],
  register: [...refusalRetentions],
  onReady: startRefusalWatch,
} satisfies ServerPluginDefinition;
