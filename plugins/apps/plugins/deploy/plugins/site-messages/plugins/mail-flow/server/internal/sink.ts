import { z } from "zod";
import type { MirrorCustomSink } from "@plugins/database/plugins/table-mirror/plugins/replica/server";
import type { MirrorRow } from "@plugins/database/plugins/table-mirror/core";
import type {
  SiteMirrorPace,
  SiteMirrorSite,
} from "@plugins/apps/plugins/deploy/plugins/site-mirror/plugins/pull/server";
import {
  MAIL_DELIVERY_PROBLEMS,
  MailDeliverySchema,
  NotifyStateSchema,
  SiteMailPurposeSchema,
} from "@plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/core";
import { CONTACT_EMAIL } from "@plugins/apps/plugins/website/plugins/shell/core";
import { recordReport } from "@plugins/reports/plugins/engine/server";
import { CANARY_DEADLINE_MS } from "../../core";
import {
  SITE_MAIL_DELIVERY_KIND,
  siteMailDeliverySummary,
  type SiteMailDeliveryPayload,
} from "./report-kinds";
import {
  deleteSends,
  upsertSends,
  type SendChange,
  type SendRow,
} from "./store";
import { siteMailCanaryDeadlineJob, siteMailRoutingCheckJob } from "./jobs";

/** The one table of the `site_mail_sends` mirror set. */
export const SITE_MAIL_SENDS_TABLE = "site_mail_sends";

/**
 * How fast a site's sends are read: a handful a day (a mail check every 4 h,
 * each visitor notification), so one page of 50 a pull, pulls 15 s apart —
 * the box link's doorbell asks for one as soon as a send is written or
 * Resend's webhook updates one, so a bounce reaches this computer within
 * seconds. A send row holds no visitor content (no address, no text).
 */
export const SENDS_PACE: SiteMirrorPace = {
  rowsPerRun: 50,
  maxBytes: 100_000,
  maxAnswerBytes: 500_000,
  minIntervalMs: 15_000,
};

/** A fact older than this when it reaches here is history: stored, never reported. */
const NEWS_MS = 24 * 60 * 60 * 1000;

// A `site_mail_sends` row as the box's change stream carries it: `to_jsonb`
// of the row, database column names. Columns a newer box adds are dropped.
const Ts = z.string().datetime({ offset: true });
const SendRowSchema = z.object({
  id: z.string(),
  purpose: SiteMailPurposeSchema,
  created_at: Ts,
  send_state: NotifyStateSchema,
  send_error: z.string().nullable(),
  sent_at: Ts.nullable(),
  delivery: MailDeliverySchema.nullable(),
  delivery_detail: z.string().nullable(),
  delivery_at: Ts.nullable(),
});

const date = (s: string | null): Date | null =>
  s === null ? null : new Date(s);

export function sendRowOf(deploymentId: string, row: MirrorRow): SendRow {
  const r = SendRowSchema.parse(JSON.parse(row));
  return {
    deploymentId,
    id: r.id,
    purpose: r.purpose,
    createdAt: new Date(r.created_at),
    sendState: r.send_state,
    sendError: r.send_error,
    sentAt: date(r.sent_at),
    delivery: r.delivery,
    deliveryDetail: r.delivery_detail,
    deliveryAt: date(r.delivery_at),
  };
}

/** The report a change files: a send newly refused, or a delivery newly a problem. */
export function deliveryProblemOf(
  { row, before }: SendChange,
  now: number,
): SiteMailDeliveryPayload | null {
  const base = {
    deploymentId: row.deploymentId,
    sendId: row.id,
    purpose: row.purpose,
    contact: CONTACT_EMAIL,
  };
  if (row.sendState === "failed" && before?.sendState !== "failed") {
    if (now - row.createdAt.getTime() > NEWS_MS) return null;
    return {
      ...base,
      problem: "refused",
      detail: row.sendError ?? null,
      at: row.createdAt.toISOString(),
    };
  }
  const d = row.delivery ?? null;
  if (d === null || !MAIL_DELIVERY_PROBLEMS.has(d) || before?.delivery === d)
    return null;
  const at = row.deliveryAt ?? row.createdAt;
  if (now - at.getTime() > NEWS_MS) return null;
  return {
    ...base,
    problem: d as SiteMailDeliveryPayload["problem"],
    detail: row.deliveryDetail ?? null,
    at: at.toISOString(),
  };
}

/**
 * When a mail check's deadline is due, if this change arms one: it just left
 * the box (send + 15 min), or Resend just delivered it after deferring it —
 * the deadline at the send passed while it was still retried (delivery +
 * 15 min). Null for history (over a day old) and anything else.
 */
export function deadlineOf(
  { row, before }: SendChange,
  now: number,
): Date | null {
  if (
    row.purpose !== "canary" ||
    row.sendState !== "sent" ||
    row.sentAt == null
  )
    return null;
  if (now - row.sentAt.getTime() >= NEWS_MS) return null;
  if (before?.sendState !== "sent")
    return new Date(row.sentAt.getTime() + CANARY_DEADLINE_MS);
  if (
    before.delivery === "delayed" &&
    row.delivery === "delivered" &&
    row.deliveryAt != null
  )
    return new Date(row.deliveryAt.getTime() + CANARY_DEADLINE_MS);
  return null;
}

/**
 * The `site_mail_sends` replica's sink: each page of a deployment's sends
 * stored here (`site_mail_flow_sends`), in the page's transaction. A mail
 * check that just left the box gets its deadline (and a routing check, so
 * the MX and rule facts are as fresh as the check); a send newly refused or
 * newly bounced, complained, suppressed or failed files `site-mail-delivery`.
 * A fact over a day old when it arrives (a first copy, the computer off) is
 * stored and never reported: history, not news.
 */
export function sendsSink(
  site: SiteMirrorSite,
  now: () => number = Date.now,
): MirrorCustomSink {
  return {
    async apply(tx, batch) {
      const rows: SendRow[] = [];
      const gone: string[] = [];
      for (const b of batch) {
        if (b.table !== SITE_MAIL_SENDS_TABLE) {
          throw new Error(
            `site-messages/mail-flow: the sends sink was handed table "${b.table}" — it reads ${SITE_MAIL_SENDS_TABLE} only`,
          );
        }
        rows.push(...b.upserts.map((u) => sendRowOf(site.deploymentId, u.row)));
        for (const pk of b.deletes) {
          if (typeof pk.id !== "string") {
            throw new Error(
              `site-messages/mail-flow: a ${SITE_MAIL_SENDS_TABLE} tombstone without a text id: ${JSON.stringify(pk)}`,
            );
          }
          gone.push(pk.id);
        }
      }
      await deleteSends(tx, site.deploymentId, gone);
      const changes = await upsertSends(tx, site.deploymentId, rows);
      const t = now();
      let routing = false;
      for (const c of changes) {
        const deadline = deadlineOf(c, t);
        if (deadline !== null) {
          await siteMailCanaryDeadlineJob.enqueue(
            { deploymentId: site.deploymentId, sendId: c.row.id },
            { tx, runAt: deadline },
          );
          routing = true;
        }
        const problem = deliveryProblemOf(c, t);
        if (problem !== null) {
          await recordReport({
            kind: SITE_MAIL_DELIVERY_KIND,
            source: "server-mail-flow",
            message: siteMailDeliverySummary(problem),
            data: problem,
          });
        }
      }
      if (routing)
        await siteMailRoutingCheckJob.enqueue({ asked: true }, { tx });
    },
  };
}
