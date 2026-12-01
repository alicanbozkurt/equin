import { getConfig } from "@plugins/config_v2/server";
import {
  defineJob,
  NonRetryableError,
} from "@plugins/infra/plugins/jobs/server";
import { safeFetch, SsrfError } from "@plugins/infra/plugins/safe-fetch/server";
import { recordNotification } from "@plugins/shell/plugins/notifications/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { mailComposeConfig } from "@plugins/apps/plugins/mail/plugins/compose/core";
import {
  mailApp,
  mailThreadRoute,
} from "@plugins/apps/plugins/mail/plugins/shell/core";
import { z } from "zod";
import { createUnsubscriber, UnsubscribeRefusedError } from "../../server";

/** RFC 8058's POST: the one body it defines, nothing else sent (no cookies, no credentials). */
async function oneClickPost(url: string): Promise<number> {
  let res: Response;
  try {
    res = await safeFetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: "List-Unsubscribe=One-Click",
      timeoutMs: 30_000,
    });
  } catch (err) {
    // A target that is not a public address never becomes one: no retry.
    if (err instanceof SsrfError)
      throw new UnsubscribeRefusedError(
        `The sender's unsubscribe address is not public: ${err.message}`,
      );
    throw err;
  }
  // Its body says nothing we act on; read it so the connection is freed.
  await res.arrayBuffer();
  return res.status;
}

export const unsubscriber = createUnsubscriber({
  threadSummary: (id) => mailCache.threadSummary(id),
  // The same undo window as a sent message (the user's one setting).
  undoMs: () => getConfig(mailComposeConfig).undoSendSeconds * 1000,
  enqueue: async (id, runAt) => {
    await mailUnsubscribeJob.enqueue(
      { id, runAt: runAt.toISOString() },
      { runAt },
    );
  },
  changed: () => mailCache.derivedChanged(),
  oneClickPost,
  sender: (accountId) => mailCache.sender(accountId),
});

/**
 * Makes an unsubscribe once its undo window is over: the one-click POST, or
 * the unsubscribe mail. Retried through an outage (a POST is idempotent; a
 * mail is looked up before it is sent again); refused as asked, or given up,
 * the row says why and the bell has it.
 */
export const mailUnsubscribeJob = defineJob({
  name: "mail.unsubscribe",
  description:
    "Unsubscribes you from a mail sender once the undo window after your click is over: a one-click request to the sender, or an unsubscribe mail sent from your account.",
  hold: "seconds",
  input: z.object({ id: z.string(), runAt: z.string() }),
  event: z.never(),
  dedup: "none",
  maxAttempts: 6,
  run: async ({ input }) => {
    try {
      await unsubscriber.run(input.id, input.runAt);
    } catch (err) {
      if (err instanceof UnsubscribeRefusedError)
        throw new NonRetryableError(err.message, { cause: err });
      throw err;
    }
  },
  onDead: async ({ input, death }) => {
    const r = await unsubscriber.failed(input.id, death.error);
    if (r === null) return;
    await recordNotification({
      type: "mail.unsubscribe-failed",
      category: "other",
      title: "Couldn't unsubscribe",
      description: death.error,
      variant: "error",
      linkTo: mailThreadRoute.link(mailApp, { threadId: r.threadId }),
    });
  },
});
