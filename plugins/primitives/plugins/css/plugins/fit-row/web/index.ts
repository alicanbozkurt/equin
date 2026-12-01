import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { FitRow, type FitRowProps } from "./internal/fit-row";
export { fitCount } from "./internal/fit-count";

export default {
  description:
    'Fit-as-many row: <FitRow total more> shows the longest run of its items that fits the room it is given, then a count of the rest ("+N"), re-fitting as the room or the items resize.',
  contributions: [],
} satisfies PluginDefinition;
