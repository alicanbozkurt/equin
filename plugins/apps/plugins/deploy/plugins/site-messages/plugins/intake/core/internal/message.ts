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
export const MAX_SITE_MESSAGE_BODY_BYTES = 8192;
/** A message's length, after trimming. */
export const MAX_MESSAGE_LENGTH = 5000;
/** RFC 5321's limit on a forward path. */
export const MAX_REPLY_TO_LENGTH = 254;

/**
 * What the contact form posts to `POST /api/site-messages`. The server reads
 * the visitor's IP and user agent from the request itself — never the body.
 */
export const SiteMessageBodySchema = z
  .object({
    message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
    replyTo: z.string().trim().max(MAX_REPLY_TO_LENGTH).email(),
    /** The hidden `website` field (visitor-guard): filled → spam. */
    honeypot: VisitorHoneypotSchema,
    /** Milliseconds from the form opening to Send. */
    elapsedMs: VisitorElapsedMsSchema,
    /** `location.host` — the gateway rewrites the `Host` header. */
    host: SiteHostSchema,
    /** The page the form was sent from (its query string is dropped). */
    page: PagePathSchema,
  })
  .strict();
export type SiteMessageBody = z.infer<typeof SiteMessageBodySchema>;

/**
 * What the endpoint answers. Spam is answered `sent` too, so a bot learns
 * nothing about why its message went nowhere. `rate-limited` is the one
 * refusal a person may meet, with how long to wait.
 */
export const SiteMessageResponseSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("sent") }).strict(),
  z
    .object({
      kind: z.literal("rate-limited"),
      retryAfterS: z.number().int().min(1),
    })
    .strict(),
]);
export type SiteMessageResponse = z.infer<typeof SiteMessageResponseSchema>;
