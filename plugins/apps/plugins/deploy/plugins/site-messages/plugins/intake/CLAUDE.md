# intake

Visitor messages, on the deployed box. The website's contact card
(`apps/website/landing/contact`) posts here; the deploy app's
[`inbox`](../inbox/CLAUDE.md) reads the stored messages from its copy of this
table (the mirror set below). This plugin knows nothing about SSH or the
deploy UI.

**A site takes messages by importing the `web` barrel** (`useSendSiteMessage()`),
never only `core`: a composition's closure follows same-runtime imports, so a
site importing just the endpoint contract would ship the form without this
server half (endpoint, table, notify and confirm jobs). Verified with `resolveComposition`
for `website`.

## The endpoint — `POST /api/site-messages`

- `capBodySize(8 KB)` (from `analytics/host-only`), then a strict zod body
  (`core/internal/message.ts`): `message` 1–5000 chars after trim, `replyTo` an
  email ≤ 254, `honeypot`, `elapsedMs`, and the page's `host` / `page`
  (collect's schemas — the gateway rewrites `Host`).
- Answers `{ kind: "sent" } | { kind: "rate-limited", retryAfterS }`.

## Abuse protection (all server-side)

The rules are [`apps/deploy/visitor-guard`](../../../visitor-guard/CLAUDE.md)'s,
shared with the site's other public forms; this plugin owns only its windows
and its table.

1. **Rate limit** per visitor (`SITE_MESSAGE_RATE_WINDOWS` in `intake.ts`,
   checked by visitor-guard's `rateDecision`): 3 per 10 minutes, 10 per day,
   per `ip_hash` (visitor-guard's `ipHash`: `sha256(install salt ‖ ip)`, the
   salt in `visitor_guard_salt`). The IP comes from `requestClientIp` and is
   never stored. Every stored message counts, spam included. Checked under a
   transaction-scoped advisory lock on the hash, so a burst cannot race past
   it. Over → `rate-limited`, nothing stored.
2. **Spam** (visitor-guard's `classifyVisitor`): honeypot filled,
   `elapsedMs < 3000`, or `isBotUserAgent` → stored `verdict: spam` with its `spam_reason`,
   `notify_state` / `confirm_state: skipped`, and still answered `sent`, so a bot learns nothing.
3. **Retention** (`retention.ts`): spam is swept after 30 days
   (`defineRetention`, `perWorktree: true` — a deployed release is never main).
   Accepted messages are kept.

`site_messages` is `ExcludeFromChangeFeed`: public traffic writes it and
nothing renders it live on the box.

## The notification — `site-messages.notify`

Enqueued in the message row's own transaction (`intake.ts` takes the enqueue
as a dependency). `defineJob`, keyed by message, `serial` (so the cap's count
is exact), `hold: "seconds"` (a 15 s timeout on the Resend call), 5 attempts.
`notify.ts`:

- `readDeploySecret(RESEND_API_KEY)` (`apps/deploy/deploy-secrets`) — the key
  is declared in `core/internal/secret.ts` and reaches the box only once the
  user approves it on the deployment's Secrets section. `unset` →
  `not-configured`, nothing thrown: a dev worktree has no key by design.
- **Daily cap**: at most 30 emails in any 24 h. Past it → `throttled`; the
  next email that goes out says how many were held since the last one.
- Sends through `integrations/resend` from `equin <noreply@equin.ai>` to the
  site's `CONTACT_EMAIL`, reply-to the visitor, subject "Website message from
  <replyTo>", plain text (the message, the page, the time).
- A failed send records `notify_error` and throws so the job retries; the last
  attempt records `failed` first.

## The confirmation — `site-messages.confirm`

The visitor's copy, so they know the message arrived (`confirm.ts`). Its own
job, enqueued with the notification in the same transaction — a retry of one
email never resends the other — and its own columns (`confirm_state`,
`confirm_error`, `confirmed_at`; the same states as `notify_state`, rows from
before confirmations read `skipped`). Same job shape and the same
`sendOrRecord` send/retry path as the notification.

- From `equin <noreply@equin.ai>` to the visitor, reply-to `CONTACT_EMAIL`,
  subject "We received your message", plain text: that it arrived, the message
  quoted, the page and the time.
- **Caps** — the form takes any address, so the confirmation must not become a
  way to mail strangers: at most 30 confirmations in any 24 h, and at most 3 to
  one address (case-insensitive) in any 24 h. Past either → `throttled`, never
  sent later. Spam is never confirmed.

## The mirror set — `site_messages`

`server/internal/mirror.ts` declares the table-mirror set
`SITE_MESSAGES_MIRROR_SET_ID` (`site_messages`) = `site_messages` with
`omit: [ip_hash]` (`database/table-mirror/source`; the salt is visitor-guard's,
declared `NeverMirrored` there): the deploy app (`apps/deploy/site-mirror`)
copies every message, the notify / confirm jobs' updates as changes and the
spam sweep's deletes as tombstones, while the salted IP hash and the salt
never leave the box. `ip_hash` is nullable only because an omitted column must
be (a copy's row is valid without it); the intake always writes one. A release
from before the set answers the deploy app `unknown-set` ("deploy it again").
The inbox reads the copy with this plugin's `siteMessages` table (server
barrel), so its SQL names the intake's own columns.

## Sends to the site's own address — `site_mail_sends`

Design: `research/2026-12-01-global-email-health-flow.md` (Box half).

One row per email the site sends to `CONTACT_EMAIL` (`tables.ts`, id kind
`msend`): `purpose` `notify` (with `message_id`) or `canary`, the send
(`send_state` in `NotifyState`, `send_error`, `sent_at`, Resend's `email_id`)
and what Resend's webhook said of it (`delivery` in `MailDelivery` —
`delivered | delayed | bounced | complained | suppressed | failed` —
`delivery_detail`, `delivery_at`). `mail-sends.ts`:

- The row is written `pending` BEFORE the send and its id travels as the
  Resend tag `equin_send` (`ResendEmail.tags`), so a webhook event names its
  row even before the send's answer was stored. A retry of the same job
  reuses the pending row (one row, one tag); the send goes through the shared
  `sendOrRecord` path (`notify-send.ts`), settling `sent` (with `email_id`) or,
  on the last attempt, `failed`.
- **The notification** writes one per message it sends or finally fails (not
  for `not-configured` / `throttled` / `skipped`).
- **The mail check — `site-messages.mail-check`**: a scheduled `defineJob`
  (`0 */4 * * *`, `perWorktree: true` so it runs on a deployed release,
  `singleton`, 3 attempts). A marked email from `NOTIFY_FROM` to
  `CONTACT_EMAIL` (reply-to the same), subject `CANARY_SUBJECT_PREFIX` + the
  send id (`canarySendIdOfSubject` in `core` reads it back — the computer's
  Mail account matches arrivals with it). It goes to hello@ itself, so a
  suppression of that address shows. Without a key: a `not-configured` row,
  nothing sent. Outside the notification's daily cap (that counts
  `site_messages` only). The schedule is the documented exception to
  no-polling: mail that fails to arrive sends no signal.
- **A check asked for now** — host-only `POST
  /api/host-only/site-messages/mail-check` (`askMailCheckEndpoint`), curled
  over SSH by the computer's Email row (Check again, `../mail-flow`): it
  enqueues the same job at once and answers `started` with the box's clock
  (the asked check is the first created at or after it), unless
  `mailCheckAskDecision` refuses — `in-flight` (a check still `pending`, under
  10 min old: an older one was left by a dead run), `cooldown` (the newest check under
  2 min old, `MAIL_CHECK_ASK_COOLDOWN_MS`) or `daily-cap` (24 checks in
  24 h, `MAIL_CHECKS_PER_DAY_MAX`: Resend's free plan sends 100 a day,
  shared with the notifications). The schedule is never refused.

## The Resend webhook — `POST /api/site-messages/resend-events`

`resend-events.ts`, `svix.ts`. Public (`resendEventsEndpoint`, `internal`:
no browser calls it); body capped at 64 KB.

- **Authentication**: the Svix signature, verified over the raw bytes before
  parsing — HMAC-SHA256 of `<svix-id>.<svix-timestamp>.<body>` keyed by the
  base64 after `whsec_` of the `RESEND_WEBHOOK_SECRET` deploy secret
  (optional), any `v1,` entry matching in constant time, the timestamp within
  5 minutes. No secret → 503; a mismatch → 401; a body that is not an event → 400.
- Maps `email.delivered | delivery_delayed | bounced | complained | suppressed
  | failed`; any other type → 204. The row is found by the `equin_send` tag,
  then by `email_id`; none (a visitor's confirmation, which is not tagged) →
  204 and dropped.
- `shouldApplyDelivery`: an older event never overwrites a newer one, and
  `delayed` never overwrites a terminal state. Applied under a row lock.
  `delivery_detail` is one line of the provider's words (≤ 500 chars).
- A `notify` send also stamps `site_messages.notify_delivery`,
  `notify_delivery_detail` and `notify_delivery_at` — mirrored, so the
  inbox's Messages tab shows "Email bounced" instead of "Emailed".

## The mirror set — `site_mail_sends`

`SITE_MAIL_SENDS_MIRROR_SET_ID` (`site_mail_sends`) = the whole table (it
holds no visitor data), read on the computer through a sink
(`apps/deploy/site-messages/mail-flow`, which parses rows with this plugin's
`siteMailSends`, server barrel). `ExcludeFromChangeFeed`, like
`site_messages`. Rows are swept after 30 days (`retention.ts`,
`perWorktree: true`); the deletes reach the copy as tombstones.

## Tests

- `core/internal/message.test.ts` — the body's zod limits.
- `core/internal/mail-send.test.ts` — the mail check's subject round trip.
- `server/internal/svix.test.ts` — signature, rotation entries, replay window.
- `server/internal/resend-events.test.ts` — event types, tag reading, the
  detail line, `shouldApplyDelivery`.
- `server/internal/mirror.test.ts` — the set mirrors `site_messages` without
  `ip_hash`; `site_mail_sends` is its own whole set.
- The classifier and rate-limit rules are tested in `visitor-guard`.
- `server/internal/site-messages.db.test.ts` — real Postgres: intake (stored,
  spam, rate limit), notify (not-configured, sent, retry then failed, the
  cap and the held count), confirm (sent, not-configured, retry then failed,
  the per-address cap), the send rows (sent, one across retries, none
  without a key), the mail check (sent and tagged, not-configured, retries,
  outside the cap), a check asked for now (started, in flight, cooldown,
  daily cap, notifications not counted), the webhook (bounce on send and message, by email id,
  ordering, unknown mail, 401 / 503), the spam sweep.

Run with `./equin test plugins/apps/plugins/deploy/plugins/site-messages`.

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: useSendSiteMessage() — the contact form's send (sent or rate-limited); a site takes messages by importing this barrel, which pulls the intake's server half into its composition. Registers the site-message (smsg) and site-mail-send (msend) id kinds with the web id registry — the server barrel registers the same kinds. Owns site_messages: the public POST /api/site-messages endpoint (body capped at 8 KB; honeypot, a send under three seconds or a bot user agent stored as spam and still answered sent; 3 per 10 minutes and 10 per day per salted IP hash, the IP never stored), the site-messages.notify job emailing each accepted message through Resend from the approved RESEND_API_KEY deploy secret (not-configured without one, at most 30 emails a day, the rest held and counted in the next), the site-messages.confirm job emailing the visitor a copy so they know it arrived (at most 30 a day and 3 a day per address), the 30-day spam sweep, and the site_messages mirror set the deploy app copies (ip_hash omitted). Owns site_mail_sends: one row per email the site sends to its own address (each notification, and the site-messages.mail-check job's marked check email every 4 hours, and one at once on the host-only POST /api/host-only/site-messages/mail-check the computer's Email row asks over SSH — refused while one is being sent, within 2 min of the newest and past 24 checks a day), tagged in Resend so the public POST /api/site-messages/resend-events webhook (Svix-signed with the optional RESEND_WEBHOOK_SECRET deploy secret, 503 without it) records whether each was delivered, delayed, bounced, complained of, suppressed or failed — on the notified message too; its own site_mail_sends mirror set and a 30-day sweep.
- Web:
  - Contributes:
    - `IdKinds.Kind` "msend"
    - `IdKinds.Kind` "smsg"
  - Uses:
    - `ids.IdKinds`
    - `infra/endpoints.useFetchEndpoint`
  - Exports (values): `useSendSiteMessage`
- Server:
  - Contributes:
    - `ids.kind` "msend"
    - `ids.kind` "smsg"
    - `change-feed-exclusion` "site_mail_sends"
    - `change-feed-exclusion` "site_messages"
    - `table-mirror-set` "site_mail_sends"
    - `table-mirror-set` "site_messages"
  - Uses:
    - `apps/deploy/analytics/host-only.capBodySize`
    - `apps/deploy/analytics/host-only.hostOnly`
    - `apps/deploy/analytics/host-only.requestClientIp`
    - `apps/deploy/deploy-secrets.readDeploySecret`
    - `apps/deploy/visitor-guard.classifyVisitor`
    - `apps/deploy/visitor-guard.ipHash`
    - `database.db`
    - `database/sql-column.parsedText`
    - `database/table-mirror/source.defineMirrorSet`
    - `database/table-mirror/source.MirrorSet`
    - `ids.idColumn`
    - `ids.IdKinds`
    - `infra/endpoints.implement`
    - `infra/endpoints.rawEndpointHandler`
    - `infra/jobs.defineJob`
    - `infra/retention.defineRetention`
    - `integrations/resend.sendEmail`
    - `network/live/change-feed.ExcludeFromChangeFeed`
  - DB schema: `plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/server/internal/tables.ts`
  - Exports (values):
    - `insertReceivedSiteMessage`
    - `siteMailSends`
    - `siteMessages`
  - Register:
    - `defineJob('site-messages.notify')`
    - `defineJob('site-messages.confirm')`
    - `defineJob('site-messages.mail-check')`
    - `defineJob('retention.site_messages')`
    - `defineJob('retention.site_mail_sends')`
  - Routes:
    - `POST /api/site-messages`
    - `POST /api/site-messages/resend-events`
    - `POST /api/host-only/site-messages/mail-check`
- Core:
  - Uses:
    - `apps/deploy/analytics/collect.PagePathSchema`
    - `apps/deploy/analytics/collect.SiteHostSchema`
    - `apps/deploy/deploy-secrets.defineDeploySecret`
    - `apps/deploy/visitor-guard.VisitorElapsedMsSchema`
    - `apps/deploy/visitor-guard.VisitorHoneypotSchema`
    - `ids.defineIdKind`
    - `ids.IdOf`
    - `infra/endpoints.defineEndpoint`
  - Exports (types):
    - `MailCheckAskAnswer`
    - `MailDelivery`
    - `NotifyState`
    - `SiteMailPurpose`
    - `SiteMailSendId`
    - `SiteMessageBody`
    - `SiteMessageId`
    - `SiteMessageResponse`
    - `SiteMessageVerdict`
  - Exports (values):
    - `askMailCheckEndpoint`
    - `canarySendIdOfSubject`
    - `canarySubject`
    - `MAIL_CHECK_ASK_COOLDOWN_MS`
    - `MAIL_CHECK_PENDING_MAX_MS`
    - `MAIL_CHECKS_PER_DAY_MAX`
    - `MAIL_DELIVERIES`
    - `MAIL_DELIVERY_PROBLEMS`
    - `MAIL_SEND_RETENTION_DAYS`
    - `MAIL_SEND_TAG`
    - `MailCheckAskAnswerSchema`
    - `MailDeliverySchema`
    - `MAX_MESSAGE_LENGTH`
    - `MAX_REPLY_TO_LENGTH`
    - `MAX_RESEND_EVENT_BODY_BYTES`
    - `MAX_SITE_MESSAGE_BODY_BYTES`
    - `NOTIFY_STATES`
    - `NotifyStateSchema`
    - `RESEND_API_KEY`
    - `RESEND_WEBHOOK_SECRET`
    - `resendEventsEndpoint`
    - `sendSiteMessageEndpoint`
    - `SITE_MAIL_PURPOSES`
    - `SITE_MAIL_SENDS_MIRROR_SET_ID`
    - `SITE_MESSAGE_VERDICTS`
    - `SITE_MESSAGES_MIRROR_SET_ID`
    - `SiteMailPurposeSchema`
    - `siteMailSendIdKind`
    - `SiteMessageBodySchema`
    - `siteMessageIdKind`
    - `SiteMessageResponseSchema`
    - `SiteMessageVerdictSchema`
    - `SPAM_RETENTION_DAYS`
- Cross-plugin:
  - Imported by:
    - `apps/deploy/fixtures`
    - `apps/deploy/site-messages/inbox`
    - `apps/deploy/site-messages/mail-flow`
    - `apps/website/landing/contact`
- Deploy-secrets:
  - Deploy secrets:
    - `RESEND_API_KEY` — Resend API key the site uses to email you each message a visitor sends through its contact form.
    - `RESEND_WEBHOOK_SECRET` — Signing secret of the Resend webhook that tells the site whether its emails to you were delivered, bounced or suppressed.

<!-- AUTOGENERATED:END -->
