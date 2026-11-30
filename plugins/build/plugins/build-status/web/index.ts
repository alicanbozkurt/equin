import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export {
  BUILD_STATUS_META,
  BUILD_STATUS_OPTIONS,
  BuildStatusBadge,
  BuildStatusChip,
  BuildStatusDot,
} from "./components/build-status";

export default {
  description:
    "Single source of truth for build-run status display metadata — label and status tone (running live, success, failed, superseded / interrupted / killed faint, out-of-memory attention) per BuildStatus, its dot and badge variant derived from the tone.",
} satisfies PluginDefinition;
