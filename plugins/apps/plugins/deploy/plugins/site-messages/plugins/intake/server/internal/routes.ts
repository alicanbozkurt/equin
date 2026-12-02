import { db } from "@plugins/database/server";
import { readDeploySecret } from "@plugins/apps/plugins/deploy/plugins/deploy-secrets/server";
import { implement } from "@plugins/infra/plugins/endpoints/server";
import {
  capBodySize,
  hostOnly,
  requestClientIp,
} from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/host-only/server";
import {
  askMailCheckEndpoint,
  MAX_RESEND_EVENT_BODY_BYTES,
  MAX_SITE_MESSAGE_BODY_BYTES,
  RESEND_WEBHOOK_SECRET,
  sendSiteMessageEndpoint,
} from "../../core";
import { recordSiteMessage } from "./intake";
import { mailCheckAskDecision } from "./mail-sends";
import {
  siteMessagesConfirmJob,
  siteMessagesMailCheckJob,
  siteMessagesNotifyJob,
} from "./notify-job";
import { handleResendEvent } from "./resend-events";

export const handleSendSiteMessage = capBodySize(
  MAX_SITE_MESSAGE_BODY_BYTES,
  implement(sendSiteMessageEndpoint, ({ body, req }) =>
    recordSiteMessage(
      db,
      body,
      {
        ip: requestClientIp(req),
        userAgent: req.headers.get("user-agent") ?? "",
        now: new Date(),
      },
      async (messageId, tx) => {
        await siteMessagesNotifyJob.enqueue({ messageId }, { tx });
        await siteMessagesConfirmJob.enqueue({ messageId }, { tx });
      },
    ),
  ),
);

export const handleResendEvents = capBodySize(
  MAX_RESEND_EVENT_BODY_BYTES,
  async (req) =>
    handleResendEvent(req, {
      dbx: db,
      secret: await readDeploySecret(RESEND_WEBHOOK_SECRET),
      nowMs: Date.now(),
    }),
);

/**
 * The computer's Email row asks for a mail check now (Check again, over SSH):
 * the scheduled job's run, enqueued at once when the bounds allow it.
 */
export const handleAskMailCheck = hostOnly(
  implement(askMailCheckEndpoint, async () => {
    const answer = await mailCheckAskDecision(db, new Date());
    if (answer.kind === "started") await siteMessagesMailCheckJob.enqueue({});
    return answer;
  }),
);
