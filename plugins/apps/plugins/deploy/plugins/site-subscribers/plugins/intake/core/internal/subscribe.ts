import { z } from "zod";
import {
  PagePathSchema,
  SiteHostSchema,
} from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/collect/core";
import {
  VisitorElapsedMsSchema,
  VisitorHoneypotSchema,
} from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";

/** A request whose declared `Content-Length` exceeds this is refused (413). */
export const MAX_SUBSCRIBE_BODY_BYTES = 2048;
/** RFC 5321's limit on a forward path. */
export const MAX_SUBSCRIBER_EMAIL_LENGTH = 254;

/** Where on the site the address was entered. */
export const SUBSCRIBE_SOURCES = ["footer", "home", "contact"] as const;
export const SubscribeSourceSchema = z.enum(SUBSCRIBE_SOURCES);
export type SubscribeSource = z.infer<typeof SubscribeSourceSchema>;

/**
 * What a signup field posts to `POST /api/site-subscribers`. The server reads
 * the visitor's IP and user agent from the request itself — never the body.
 * The address is stored trimmed and lower-cased, so one address is one row.
 */
export const SubscribeBodySchema = z
  .object({
    email: z
      .string()
      .trim()
      .toLowerCase()
      .max(MAX_SUBSCRIBER_EMAIL_LENGTH)
      .email(),
    source: SubscribeSourceSchema,
    /** The hidden `website` field (visitor-guard): filled → spam. */
    honeypot: VisitorHoneypotSchema,
    /** Milliseconds from the field showing to Subscribe. */
    elapsedMs: VisitorElapsedMsSchema,
    /** `location.host` — the gateway rewrites the `Host` header. */
    host: SiteHostSchema,
    /** The page the address was entered on (its query string is dropped). */
    page: PagePathSchema,
  })
  .strict();
export type SubscribeBody = z.infer<typeof SubscribeBodySchema>;

/**
 * What the endpoint answers. Spam, an address already on the list and a new
 * one all answer `subscribed`, so the form can neither tell a bot why it went
 * nowhere nor tell anyone whether an address is on the list. `rate-limited`
 * is the one refusal a person may meet, with how long to wait.
 */
export const SubscribeResponseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("subscribed") }).strict(),
  z
    .object({
      kind: z.literal("rate-limited"),
      retryAfterS: z.number().int().min(1),
    })
    .strict(),
]);
export type SubscribeResponse = z.infer<typeof SubscribeResponseSchema>;
