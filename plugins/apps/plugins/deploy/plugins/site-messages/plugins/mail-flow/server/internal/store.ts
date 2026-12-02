import { and, asc, desc, eq, gte, inArray, sql } from "drizzle-orm";
import type { db } from "@plugins/database/server";
import type { ReplicaTx } from "@plugins/database/plugins/table-mirror/plugins/replica/server";
import {
  MAIL_DELIVERY_PROBLEMS,
  type MailDelivery,
} from "@plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/core";
import {
  NOTIFY_WINDOW_DAYS,
  type Canary,
  type MailRouting,
  type MailSend,
  type NotifySummary,
  type SiteMailFlowState,
} from "../../core";
import {
  siteMailCanaryArrivals,
  siteMailCheckAsks,
  siteMailFlowSends,
  siteMailRouting,
} from "./tables";

/** Anything a read or write runs on: the database or an open transaction. */
export type Exec = typeof db | ReplicaTx;

/** One send as the box holds it, ready to store here. */
export type SendRow = typeof siteMailFlowSends.$inferInsert;
type StoredSend = typeof siteMailFlowSends.$inferSelect;

/** What changed for one send, for the sink to act on (a deadline, a report). */
export interface SendChange {
  row: SendRow;
  /** The send as this computer held it before, or null for a new one. */
  before: Pick<StoredSend, "sendState" | "delivery"> | null;
}

/** Store the box's sends (upserted whole), answering each one's previous state. */
export async function upsertSends(
  tx: Exec,
  deploymentId: string,
  rows: readonly SendRow[],
): Promise<SendChange[]> {
  if (rows.length === 0) return [];
  const t = siteMailFlowSends;
  const prior = await tx
    .select({ id: t.id, sendState: t.sendState, delivery: t.delivery })
    .from(t)
    .where(
      and(
        eq(t.deploymentId, deploymentId),
        inArray(
          t.id,
          rows.map((r) => r.id),
        ),
      ),
    );
  const byId = new Map(prior.map((p) => [p.id, p]));
  await tx
    .insert(t)
    .values([...rows])
    .onConflictDoUpdate({
      target: [t.deploymentId, t.id],
      set: {
        purpose: sql`excluded.purpose`,
        createdAt: sql`excluded.created_at`,
        sendState: sql`excluded.send_state`,
        sendError: sql`excluded.send_error`,
        sentAt: sql`excluded.sent_at`,
        delivery: sql`excluded.delivery`,
        deliveryDetail: sql`excluded.delivery_detail`,
        deliveryAt: sql`excluded.delivery_at`,
      },
    });
  return rows.map((row) => ({ row, before: byId.get(row.id) ?? null }));
}

/** The box forgot these sends (its 30-day sweep): so does this computer. */
export async function deleteSends(
  tx: Exec,
  deploymentId: string,
  ids: readonly string[],
): Promise<void> {
  if (ids.length === 0) return;
  await tx
    .delete(siteMailFlowSends)
    .where(
      and(
        eq(siteMailFlowSends.deploymentId, deploymentId),
        inArray(siteMailFlowSends.id, [...ids]),
      ),
    );
  await tx
    .delete(siteMailCanaryArrivals)
    .where(inArray(siteMailCanaryArrivals.sendId, [...ids]));
}

/** Record where a mail check landed — the first sighting wins. */
export async function recordArrival(
  tx: Exec,
  arrival: typeof siteMailCanaryArrivals.$inferInsert,
): Promise<boolean> {
  const inserted = await tx
    .insert(siteMailCanaryArrivals)
    .values(arrival)
    .onConflictDoNothing()
    .returning({ sendId: siteMailCanaryArrivals.sendId });
  return inserted.length > 0;
}

export async function arrivalOf(
  tx: Exec,
  sendId: string,
): Promise<typeof siteMailCanaryArrivals.$inferSelect | null> {
  const [row] = await tx
    .select()
    .from(siteMailCanaryArrivals)
    .where(eq(siteMailCanaryArrivals.sendId, sendId));
  return row ?? null;
}

export async function sendOf(
  tx: Exec,
  deploymentId: string,
  id: string,
): Promise<StoredSend | null> {
  const [row] = await tx
    .select()
    .from(siteMailFlowSends)
    .where(
      and(
        eq(siteMailFlowSends.deploymentId, deploymentId),
        eq(siteMailFlowSends.id, id),
      ),
    );
  return row ?? null;
}

/** The contact domain's routing facts as last checked, or null. */
export async function routingOf(
  tx: Exec,
  contact: string,
): Promise<MailRouting | null> {
  const domain = contact.slice(contact.indexOf("@") + 1).toLowerCase();
  const [r] = await tx
    .select()
    .from(siteMailRouting)
    .where(eq(siteMailRouting.domain, domain));
  return r === undefined
    ? null
    : {
        domain: r.domain,
        checkedAt: r.checkedAt.toISOString(),
        mx: r.mx,
        spf: r.spf,
        cloudflare: r.cloudflare,
      };
}

export async function saveRouting(tx: Exec, r: MailRouting): Promise<void> {
  const row = {
    domain: r.domain,
    checkedAt: new Date(r.checkedAt),
    mx: r.mx,
    spf: r.spf,
    cloudflare: r.cloudflare,
  };
  await tx
    .insert(siteMailRouting)
    .values(row)
    .onConflictDoUpdate({ target: siteMailRouting.domain, set: row });
}

const iso = (d: Date | null): string | null =>
  d === null ? null : d.toISOString();

function toSend(r: StoredSend): MailSend {
  return {
    id: r.id,
    purpose: r.purpose,
    createdAt: r.createdAt.toISOString(),
    sendState: r.sendState,
    sendError: r.sendError,
    sentAt: iso(r.sentAt),
    delivery: r.delivery,
    deliveryDetail: r.deliveryDetail,
    deliveryAt: iso(r.deliveryAt),
  };
}

function isProblem(d: MailDelivery | null): boolean {
  return d !== null && MAIL_DELIVERY_PROBLEMS.has(d);
}

/**
 * The week's visitor notifications, as their sends went. A problem from
 * before `provenAt` (the newest mail check seen in the Inbox was sent then)
 * is history: the path was fixed since, so it no longer counts — the
 * messages themselves stay in Deploy → the site → Messages.
 */
export function notifySummary(
  sends: readonly MailSend[],
  provenAt: string | null = null,
): NotifySummary {
  const problems = sends.filter(
    (s) =>
      (s.sendState === "failed" || isProblem(s.delivery)) &&
      (provenAt === null || Date.parse(s.createdAt) > Date.parse(provenAt)),
  );
  const delayed = sends.filter(
    (s) => s.sendState === "sent" && s.delivery === "delayed",
  );
  const ok = sends.filter(
    (s) =>
      s.sendState === "sent" &&
      (s.delivery === null || s.delivery === "delivered"),
  );
  const oldest = (xs: readonly MailSend[]) =>
    xs.length === 0
      ? null
      : xs.reduce((a, b) => (a.createdAt < b.createdAt ? a : b)).createdAt;
  return {
    ok: ok.length,
    problems: problems.length,
    problemsSince: oldest(problems),
    delayed: delayed.length,
    delayedSince: oldest(delayed),
  };
}

/**
 * The Email row's site-side facts, from this computer's tables. `none` while
 * no send was ever learned and no routing checked: no site sends mail here.
 */
export async function readFlowState(
  tx: Exec,
  contact: string,
  today: string,
): Promise<SiteMailFlowState> {
  // The window's first day, from the reader's own day (a calendar date).
  const since = new Date(`${today}T00:00:00Z`);
  since.setUTCDate(since.getUTCDate() - (NOTIFY_WINDOW_DAYS - 1));
  const s = siteMailFlowSends;
  const domain = contact.slice(contact.indexOf("@") + 1).toLowerCase();
  const [routingRow] = await tx
    .select()
    .from(siteMailRouting)
    .where(eq(siteMailRouting.domain, domain));
  const canaryRows = await tx
    .select()
    .from(s)
    .where(eq(s.purpose, "canary"))
    .orderBy(desc(s.createdAt))
    .limit(3);
  const [latest] = await tx
    .select()
    .from(s)
    .where(inArray(s.sendState, ["sent", "failed", "not-configured"]))
    .orderBy(desc(s.createdAt))
    .limit(1);
  const notifyRows = await tx
    .select()
    .from(s)
    .where(and(eq(s.purpose, "notify"), gte(s.createdAt, since)))
    .orderBy(desc(s.createdAt))
    .limit(200);
  const [anyDelivery] = await tx
    .select({ id: s.id })
    .from(s)
    .where(sql`${s.delivery} is not null`)
    .limit(1);
  const [ask] = await tx
    .select()
    .from(siteMailCheckAsks)
    .where(eq(siteMailCheckAsks.domain, domain));
  // The check answering the ask: its deployment's first created at or after
  // the box accepted it (the box's clock, as the check's own creation).
  const askedRows =
    ask === undefined
      ? []
      : await tx
          .select()
          .from(s)
          .where(
            and(
              eq(s.deploymentId, ask.deploymentId),
              eq(s.purpose, "canary"),
              gte(s.createdAt, ask.boxAt),
            ),
          )
          .orderBy(asc(s.createdAt))
          .limit(1);
  if (
    latest === undefined &&
    canaryRows.length === 0 &&
    routingRow === undefined
  ) {
    return { kind: "none" };
  }
  const checkRows = [...canaryRows, ...askedRows];
  const arrivals =
    checkRows.length === 0
      ? []
      : await tx
          .select()
          .from(siteMailCanaryArrivals)
          .where(
            inArray(
              siteMailCanaryArrivals.sendId,
              checkRows.map((c) => c.id),
            ),
          );
  const arrivalBy = new Map(arrivals.map((a) => [a.sendId, a]));
  const toCanary = (c: StoredSend): Canary => {
    const a = arrivalBy.get(c.id);
    return {
      ...toSend(c),
      arrival:
        a === undefined
          ? null
          : { mailbox: a.mailbox, seenAt: a.seenAt.toISOString() },
    };
  };
  const canaries = canaryRows.map(toCanary);
  return {
    kind: "site",
    contact,
    canaries,
    latestSend: latest === undefined ? null : toSend(latest),
    notify: notifySummary(notifyRows.map(toSend), provenAt(canaries)),
    deliveryEvents: anyDelivery !== undefined,
    routing:
      routingRow === undefined
        ? null
        : {
            domain: routingRow.domain,
            checkedAt: routingRow.checkedAt.toISOString(),
            mx: routingRow.mx,
            spf: routingRow.spf,
            cloudflare: routingRow.cloudflare,
          },
    ask:
      ask === undefined
        ? null
        : {
            askedAt: ask.askedAt.toISOString(),
            check: askedRows[0] === undefined ? null : toCanary(askedRows[0]),
          },
  };
}

/** When the newest mail check seen in the Inbox was sent, or null. */
function provenAt(canaries: readonly Canary[]): string | null {
  const seen = canaries.find((c) => c.arrival?.mailbox === "inbox");
  return seen === undefined ? null : (seen.sentAt ?? seen.createdAt);
}
