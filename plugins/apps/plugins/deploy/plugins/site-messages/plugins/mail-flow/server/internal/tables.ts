import {
  boolean,
  index,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import {
  parsedJson,
  parsedText,
} from "@plugins/database/plugins/sql-column/server";
import {
  MailDeliverySchema,
  NotifyStateSchema,
  SiteMailPurposeSchema,
} from "@plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/core";
import {
  CanaryArrivalSchema,
  CloudflareReadSchema,
  MxReadSchema,
} from "../../core";

/**
 * This computer's record of every email a deployed site sent to its own
 * address (the box's `site_mail_sends`, read through the mirror's sink —
 * `sink.ts`), per deployment. Holds no visitor content: a purpose, the
 * send's state and Resend's word on its delivery. A row goes with its box
 * row (the box sweeps them after 30 days; the tombstone reaches here).
 */
export const siteMailFlowSends = pgTable(
  "site_mail_flow_sends",
  {
    deploymentId: text("deployment_id").notNull(),
    id: text("id").notNull(),
    purpose: parsedText("purpose", SiteMailPurposeSchema).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull(),
    sendState: parsedText("send_state", NotifyStateSchema).notNull(),
    sendError: text("send_error"),
    sentAt: timestamp("sent_at", { withTimezone: true }),
    delivery: parsedText("delivery", MailDeliverySchema),
    deliveryDetail: text("delivery_detail"),
    deliveryAt: timestamp("delivery_at", { withTimezone: true }),
  },
  (t) => [
    primaryKey({ columns: [t.deploymentId, t.id] }),
    index("site_mail_flow_sends_created_at_idx").on(t.createdAt),
  ],
);

/**
 * Where each mail check landed in the Mail account, as the Mail cache's
 * change sync first saw it (`arrivals.ts`). Its own table, keyed by the
 * check's send id: Gmail's push often beats the mirror, so an arrival may be
 * recorded before its send is. Swept with the sends (`retention`).
 */
export const siteMailCanaryArrivals = pgTable("site_mail_canary_arrivals", {
  sendId: text("send_id").primaryKey(),
  mailbox: parsedText("mailbox", CanaryArrivalSchema.shape.mailbox).notNull(),
  seenAt: timestamp("seen_at", { withTimezone: true }).notNull(),
  threadId: text("thread_id").notNull(),
});

/**
 * The contact address's domain as last checked from this computer
 * (`routing.ts`): its MX, its SPF, and what Cloudflare Email Routing does
 * with the address. One row per domain, replaced by each check.
 */
export const siteMailRouting = pgTable("site_mail_routing", {
  domain: text("domain").primaryKey(),
  checkedAt: timestamp("checked_at", { withTimezone: true }).notNull(),
  mx: parsedJson("mx", MxReadSchema).notNull(),
  spf: boolean("spf"),
  cloudflare: parsedJson("cloudflare", CloudflareReadSchema).notNull(),
});

/**
 * The newest mail check asked for from this computer (Check again) that a
 * box accepted, per contact domain: the Email row shows the path being
 * checked again until that check's facts arrive (`siteMailHops`). `askedAt`
 * is this computer's clock (how long to wait for it); `boxAt` the box's when
 * it accepted — the asked check is that deployment's first one created at or
 * after it, on the box's own clock.
 */
export const siteMailCheckAsks = pgTable("site_mail_check_asks", {
  domain: text("domain").primaryKey(),
  askedAt: timestamp("asked_at", { withTimezone: true }).notNull(),
  deploymentId: text("deployment_id").notNull(),
  boxAt: timestamp("box_at", { withTimezone: true }).notNull(),
});
