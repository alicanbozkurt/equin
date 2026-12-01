import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { implementMachine } from "@plugins/infra/plugins/endpoints/machine";
import { ExcludeFromFork } from "@plugins/database/plugins/admin/server";
import { requestMailUnsubscribe, undoMailUnsubscribe } from "../core";
import { _mailUnsubscribes } from "../server";
import { mailUnsubscribeJob, unsubscriber } from "./internal/served";

export default {
  description:
    "Mail's Unsubscribe, desktop half: POST /api/mail/unsubscribe (a thread's sender left after the undo window — compose's undo-send delay — one standing request per sender) and its undo, and the mail.unsubscribe job that makes it: RFC 8058's one-click POST through safe-fetch (SSRF-guarded), or an unsubscribe mail sent from the account through the provider (unsigned, looked up before any resend); given up, the row says why and a notification links the thread. mail_unsubscribes is left out of worktree forks (a fork must never make main's queued unsubscribes).",
  httpRoutes: {
    [requestMailUnsubscribe.route]: implementMachine(
      requestMailUnsubscribe,
      ({ body }) => unsubscriber.request(body.threadId),
    ),
    [undoMailUnsubscribe.route]: implementMachine(
      undoMailUnsubscribe,
      ({ params }) => unsubscriber.undo(params.id),
    ),
  },
  register: [mailUnsubscribeJob],
  contributions: [
    ExcludeFromFork({
      table: _mailUnsubscribes,
      reason:
        "Mail unsubscribes: a worktree forked from main must never make main's queued unsubscribes.",
    }),
  ],
} satisfies MachinePluginDefinition;
