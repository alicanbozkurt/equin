import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { decisionsCarry } from "./internal/carry";

export default {
  description:
    "A hand-off's decisions carry (Handoff.Carry): every open decision of the task that handed off moves to its successor (decisions' handOverDecisions), so the user's answers reach the agent now doing the work; closed ones stay.",
  contributions: [decisionsCarry],
} satisfies ServerPluginDefinition;
