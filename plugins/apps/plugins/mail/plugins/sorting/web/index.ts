import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ConfigV2 } from "@plugins/config_v2/web";
import { HealthReport } from "@plugins/shell/plugins/health-report/web";
import {
  mailBundlesConfig,
  mailSortCorrectionIdKind,
  mailSortingConfig,
} from "../core";
import { IdKinds } from "@plugins/ids/web";
import { useSortingHealth } from "./internal/use-sorting-health";

export default {
  description:
    "Mail v2 sorting, browser half: registers the mail-sorting switch (on by default) and the mail-bundles setting (labels as bundles, per label) for Settings → Config, and the health report's Mail sorting row (absent while off; attention while Claude Code cannot run and mail waits, a message has waited over 5 minutes, or some could not be sorted; in progress while the model sorts).",
  contributions: [
    IdKinds.Kind({ kind: mailSortCorrectionIdKind }),
    ConfigV2.WebRegister({ descriptor: mailSortingConfig }),
    ConfigV2.WebRegister({ descriptor: mailBundlesConfig }),
    HealthReport.Row({
      kind: "status",
      id: "mail-sorting",
      title: "Mail sorting",
      useStatus: useSortingHealth,
    }),
  ],
} satisfies PluginDefinition;
