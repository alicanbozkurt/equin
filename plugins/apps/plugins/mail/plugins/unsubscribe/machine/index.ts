import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { _mailUnsubscribes, MailUnsubscribe } from "../server";
import { oneClickPost } from "./internal/one-click-post";

export default {
  description:
    "Mail's Unsubscribe, desktop half: the one-click transport — RFC 8058's POST through safe-fetch (SSRF-guarded, no cookies), the only way a request reaches a sender's server — and mail_unsubscribes left out of worktree forks (a fork must never make main's queued unsubscribes).",
  contributions: [
    MailUnsubscribe.OneClick({ id: "safe-fetch", post: oneClickPost }),
    ExcludeFromFork({
      table: _mailUnsubscribes,
      reason:
        "Mail unsubscribes: a worktree forked from main must never make main's queued unsubscribes.",
    }),
  ],
} satisfies MachinePluginDefinition;
