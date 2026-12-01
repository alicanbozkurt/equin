import { eq } from "drizzle-orm";
import { z } from "zod";
import type { DeploySecretValue } from "@plugins/apps/plugins/deploy/plugins/deploy-secrets/server";
import {
  MAIL_SEND_TAG,
  siteMailSendIdKind,
  type MailDelivery,
} from "../../core";
import type { SiteMessagesDb } from "./db";
import { svixHeadersOf, verifySvixSignature } from "./svix";
import { siteMailSends, siteMessages } from "./tables";

// Resend's webhook (https://resend.com/docs/dashboard/webhooks/event-types):
// what became of each email the site sent to its own address, stamped on its
// `site_mail_sends` row (and, for a notification, on the message).

/** Resend's event types this endpoint records, and the delivery each means. */
const DELIVERY_OF_EVENT: Readonly<Record<string, MailDelivery>> = {
  "email.delivered": "delivered",
  "email.delivery_delayed": "delayed",
  "email.bounced": "bounced",
  "email.complained": "complained",
  "email.suppressed": "suppressed",
  "email.failed": "failed",
};

/** The delivery a Resend event type means; null for every other type. */
export function deliveryOfEventType(type: string): MailDelivery | null {
  return Object.hasOwn(DELIVERY_OF_EVENT, type)
    ? DELIVERY_OF_EVENT[type]!
    : null;
}

const TagsSchema = z.union([
  z.record(z.string(), z.string()),
  z.array(z.looseObject({ name: z.string(), value: z.string() })),
]);

/**
 * The parts of a Resend event read here; everything else it carries is
 * kept unread (loose objects), so a field Resend adds never refuses one.
 */
export const ResendEventSchema = z.looseObject({
  type: z.string(),
  created_at: z
    .string()
    .refine((s) => !Number.isNaN(Date.parse(s)), "not a date"),
  data: z.looseObject({
    email_id: z.string().min(1),
    tags: TagsSchema.nullish(),
    bounce: z
      .looseObject({
        message: z.string().nullish(),
        type: z.string().nullish(),
        subType: z.string().nullish(),
        diagnosticCode: z.array(z.string()).nullish(),
      })
      .nullish(),
    suppressed: z
      .looseObject({
        message: z.string().nullish(),
        type: z.string().nullish(),
      })
      .nullish(),
    failed: z.looseObject({ reason: z.string().nullish() }).nullish(),
  }),
});
export type ResendEvent = z.infer<typeof ResendEventSchema>;

/** The `equin_send` tag of an event, if it carries one naming a send. */
export function sendIdOfEvent(event: ResendEvent) {
  const tags = event.data.tags;
  const value = !tags
    ? undefined
    : Array.isArray(tags)
      ? tags.find((t) => t.name === MAIL_SEND_TAG)?.value
      : tags[MAIL_SEND_TAG];
  return value !== undefined && siteMailSendIdKind.is(value) ? value : null;
}

/** How long a delivery's detail line may be. */
export const DELIVERY_DETAIL_MAX_CHARS = 500;

/**
 * One line of the provider's words for what happened, or null when it said
 * nothing (a delivery).
 */
export function deliveryDetail(
  delivery: MailDelivery,
  event: ResendEvent,
): string | null {
  const { bounce, suppressed, failed } = event.data;
  const parts: (string | null | undefined)[] = [];
  switch (delivery) {
    case "delivered":
    case "delayed":
      return null;
    case "complained":
      parts.push("The recipient marked it as spam.");
      break;
    case "bounced": {
      const kind = [bounce?.type, bounce?.subType].filter(Boolean).join(" / ");
      parts.push(
        kind ? `${kind}:` : null,
        bounce?.message,
        bounce?.diagnosticCode?.[0],
      );
      break;
    }
    case "suppressed":
      parts.push(
        suppressed?.type ? `${suppressed.type}:` : null,
        suppressed?.message,
      );
      break;
    case "failed":
      parts.push(failed?.reason);
      break;
  }
  const line = parts
    .filter((p): p is string => typeof p === "string" && p.trim() !== "")
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  if (line === "") return null;
  return line.length > DELIVERY_DETAIL_MAX_CHARS
    ? `${line.slice(0, DELIVERY_DETAIL_MAX_CHARS - 1)}…`
    : line;
}

/** A send's delivery as stored: the state and when the event behind it happened. */
export interface StoredDelivery {
  delivery: MailDelivery | null;
  deliveryAt: Date | null;
}

/**
 * Whether an event's delivery replaces the stored one. Webhook deliveries
 * arrive in any order and may repeat: an older event never overwrites a
 * newer one, and `delayed` (the one non-terminal state) never overwrites a
 * terminal one, whatever its time — Resend may report a deferral after the
 * final verdict.
 */
export function shouldApplyDelivery(
  stored: StoredDelivery,
  next: { delivery: MailDelivery; at: Date },
): boolean {
  if (stored.delivery === null) return true;
  // A deferral never undoes a verdict; a verdict always ends a deferral,
  // whatever the clocks say (Resend may stamp a deferral after the delivery
  // it preceded).
  if (next.delivery === "delayed") return stored.delivery === "delayed";
  if (stored.delivery === "delayed") return true;
  return stored.deliveryAt === null || next.at >= stored.deliveryAt;
}

/** What one event did — for the tests. */
export type ResendEventOutcome =
  | { kind: "applied"; delivery: MailDelivery }
  /** Not a delivery event this endpoint records. */
  | { kind: "ignored-type" }
  /** Mail the site did not record (a visitor's confirmation, a swept row). */
  | { kind: "unknown-email" }
  /** Older than, or a deferral after, what the row already says. */
  | { kind: "stale" };

/**
 * Record one verified event on its send: found by its `equin_send` tag, else
 * by Resend's email id. Under a row lock, so two events for one email never
 * interleave their read and write.
 */
export async function applyResendEvent(
  dbx: SiteMessagesDb,
  event: ResendEvent,
): Promise<ResendEventOutcome> {
  const delivery = deliveryOfEventType(event.type);
  if (delivery === null) return { kind: "ignored-type" };
  const at = new Date(event.created_at);
  const tagged = sendIdOfEvent(event);
  return dbx.transaction(async (tx) => {
    const byTag = tagged
      ? await tx
          .select()
          .from(siteMailSends)
          .where(eq(siteMailSends.id, tagged))
          .for("update")
      : [];
    const [row] =
      byTag.length > 0
        ? byTag
        : await tx
            .select()
            .from(siteMailSends)
            .where(eq(siteMailSends.emailId, event.data.email_id))
            .for("update");
    if (!row) return { kind: "unknown-email" as const };
    if (!shouldApplyDelivery(row, { delivery, at })) {
      return { kind: "stale" as const };
    }
    const detail = deliveryDetail(delivery, event);
    await tx
      .update(siteMailSends)
      // A deferral after a deferral keeps the first one's instant: "delayed
      // since" — the 2 h alarm runs from it, not from each retry.
      .set({
        delivery,
        deliveryDetail: detail,
        deliveryAt:
          delivery === "delayed" &&
          row.delivery === "delayed" &&
          row.deliveryAt !== null
            ? row.deliveryAt
            : at,
      })
      .where(eq(siteMailSends.id, row.id));
    if (row.purpose === "notify" && row.messageId !== null) {
      await tx
        .update(siteMessages)
        .set({
          notifyDelivery: delivery,
          notifyDeliveryDetail: detail,
          notifyDeliveryAt: at,
        })
        .where(eq(siteMessages.id, row.messageId));
    }
    return { kind: "applied" as const, delivery };
  });
}

const text = (body: string, status: number) =>
  new Response(`${body}\n`, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });

/**
 * `POST /api/site-messages/resend-events`: verify the Svix signature over the
 * raw bytes (no secret → 503, a mismatch → 401), then parse and record the
 * event. Every recorded, ignored, unknown or stale event answers 204 — Resend
 * retries anything else.
 */
export async function handleResendEvent(
  req: Request,
  deps: { dbx: SiteMessagesDb; secret: DeploySecretValue; nowMs: number },
): Promise<Response> {
  if (deps.secret.kind === "unset") {
    return text(
      "This site has no RESEND_WEBHOOK_SECRET: approve one on the deployment's Secrets section.",
      503,
    );
  }
  const body = new Uint8Array(await req.arrayBuffer());
  const verdict = await verifySvixSignature(
    deps.secret.value,
    svixHeadersOf(req.headers),
    body,
    deps.nowMs,
  );
  if (!verdict.ok) return text(`Signature refused: ${verdict.reason}`, 401);
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder().decode(body));
  } catch (err) {
    if (!(err instanceof SyntaxError)) throw err;
    return text("The body is not JSON.", 400);
  }
  const event = ResendEventSchema.safeParse(json);
  if (!event.success) {
    return text(`Not a Resend event: ${event.error.message}`, 400);
  }
  await applyResendEvent(deps.dbx, event.data);
  return new Response(null, { status: 204 });
}
