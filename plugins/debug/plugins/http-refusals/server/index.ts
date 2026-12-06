import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";

export { recordRefusal } from "./internal/record-refusal";
export { refusalObservations, type RefusalObservation } from "./internal/sink";

export default {
  description:
    "Records every 4xx the serving backend answers into the http-refusals log channel (route key, method, path, status, body excerpt, caller) and hands each to refusalObservations, which the unusual-refusals watch (plugins/unusual) subscribes to.",
} satisfies ServerPluginDefinition;
