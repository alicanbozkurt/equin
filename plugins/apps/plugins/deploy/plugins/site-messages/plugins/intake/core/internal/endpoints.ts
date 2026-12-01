import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";
import { SiteMessageBodySchema, SiteMessageResponseSchema } from "./message";

/** Public: the contact form posts one message. */
export const sendSiteMessageEndpoint = defineEndpoint({
  route: "POST /api/site-messages",
  body: SiteMessageBodySchema,
  response: SiteMessageResponseSchema,
  access: {
    public:
      "a deployed site's visitors send it from the contact form — anonymous by design, limited by the body cap, rate limit and spam rules",
  },
});

/** A Resend webhook delivery's body is refused (413) past this. */
export const MAX_RESEND_EVENT_BODY_BYTES = 65_536;

/**
 * Where Resend posts its delivery events for the site's emails (delivered,
 * delayed, bounced, complained, suppressed, failed). Public: its
 * authentication is the delivery's Svix signature — an HMAC of
 * `id.timestamp.body` keyed by `RESEND_WEBHOOK_SECRET`, verified over the raw
 * bytes before anything of the body is read.
 */
export const resendEventsEndpoint = defineEndpoint({
  route: "POST /api/site-messages/resend-events",
  access: {
    public:
      "Resend webhook deliveries, authenticated by their Svix signature over the raw body (keyed by the RESEND_WEBHOOK_SECRET deploy secret)",
  },
  internal: {
    why: "Resend's webhook posts its delivery events; no browser sends one",
  },
});
