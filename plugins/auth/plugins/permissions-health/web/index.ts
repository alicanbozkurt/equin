import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { HealthReport } from "@plugins/shell/plugins/health-report/web";
import { useAccountsHealth } from "./internal/use-accounts-health";
import {
  AccountsGapDetail,
  AccountsReconnect,
} from "./components/accounts-health-parts";

export default {
  description:
    "The health report's Accounts row: attention while a connected account does not grant what main's features ask it for, or the read-only access agent worktrees are narrowed to, or refused its last refresh — naming the account and what is missing, with a Reconnect per account. Generic over every provider: it reads only the auth state central computes (`ungranted`).",
  contributions: [
    HealthReport.Row({
      kind: "status",
      id: "accounts",
      title: "Accounts",
      useStatus: useAccountsHealth,
      component: AccountsGapDetail,
      remedy: AccountsReconnect,
    }),
  ],
} satisfies PluginDefinition;
