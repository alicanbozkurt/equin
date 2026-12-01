import { defineDeploySecret } from "@plugins/apps/plugins/deploy/plugins/deploy-secrets/core";

/**
 * The Resend API key the box sends notification emails with. Unset (a dev
 * worktree, or a box it was never approved for) → every message is stored
 * with `notify_state: not-configured` and nothing is sent.
 */
export const RESEND_API_KEY = defineDeploySecret({
  key: "RESEND_API_KEY",
  description:
    "Resend API key the site uses to email you each message a visitor sends through its contact form.",
});

/**
 * The signing secret of the Resend webhook that reports what became of the
 * site's emails (`whsec_…`). Optional: without it the webhook endpoint
 * answers 503 and the site only knows it handed each email to Resend.
 */
export const RESEND_WEBHOOK_SECRET = defineDeploySecret({
  key: "RESEND_WEBHOOK_SECRET",
  description:
    "Signing secret of the Resend webhook that tells the site whether its emails to you were delivered, bounced or suppressed.",
  optional: true,
});
