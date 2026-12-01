# Email health: one row drawn as the path a mail takes

Task: task-1796147997-fprdes (parent task-1795653794-17p8kj). Prototype:
proto-1796061481-ghcf57?direction=flow.

## Context

From about Nov 23 to Nov 26 2026, mail to and from equin.ai was broken for
~2.5 days, and the app showed nothing:

- The nameserver move ended Namecheap forwarding, and the MX still pointed there (550).
- The visitor notification bounced in Resend, but `site_messages.notify_state` said `sent`.
- Resend then suppressed hello@.
- After the Cloudflare Email Routing switch, the catch-all was left Disabled.
- Once routing worked, forwarded mail landed in Gmail Spam.

The health report's only mail row (`mail`, in `apps/mail/cache`) covers the
Mail app reading Gmail. It said nothing about any of these failures.

The user picked the **flow** direction: one **Email** row that replaces the
Mail row and is drawn as the path a mail takes:

equin.ai (site) → Resend → MX → Cloudflare Email Routing → Gmail → Mail app

- Each step has its own dot.
- The line is green up to the first broken step.
- The diagnosis and the fix sit on the step that caused the failure.
- The row says how many visitors were affected.

## Design

### Contract: `apps/mail/health` (new, web + core)

The Email row and the hop contract. The row knows no fact owner.

- **Hop ids (core).** `EMAIL_HOPS` is the closed, ordered list of the path:
  `site, resend, mx, routing, gmail, mailapp`. It is plain data, not a slot
  order, because a mail's path is a fact rather than a layout.
- **Hop contribution (web).** `EmailFlow.Hop({ hop, name, useHop })`.
  `useHop: Hook<() => EmailHopStatus>`, where `EmailHopStatus` is one of:
  - `absent`: not on this host, so the step is not drawn.
  - `unknown`: optional `note`.
  - `ok`, `info`, `attention` or `critical`. Each carries `note`, plus an
    optional `role`, `summary` (the row's sub when this hop explains it),
    `title`, `impact` (the affected-people line) and `Callout` (a component:
    the diagnosis and its fix buttons).
- **Lead line (web).** `EmailFlow.Lead({ id, component })` is the line above
  the path ("Canary every 4 h · sent …, seen …").
- **Pure `emailFlow(hops)` (core).** It returns the row's verdict, which hops
  the rail has passed, and the focus:
  - **Level:** the worst known hop. Unknown hops only count when nothing is broken.
  - **Passed:** each hop up to the first one that isn't ok.
  - **Focus:** the last broken hop before the first unknown one, else the
    first broken hop. That is the cause, not the symptom: in the `bounced`
    state the bounce is at Resend, but the cause is routing.
- **The row.** `HealthReport.Row({ kind: "status", id: "email", title: "Email",
  useStatus, component: EmailFlowDetail })`. The detail matches the
  prototype's `Flow`: rail, nodes, callout on the focus, and the impact line.
- **Later.** More than one domain or account becomes a `kind: "set"` row of
  flows (the prototype's `accounts`). The contract above stays the same: each
  hop status is per flow.

### Mail app hop: `apps/mail/cache`

- It drops its `mail` row.
- It contributes `EmailFlow.Hop({ hop: "mailapp" })` from the same
  `mailHealth` verdict.
- `not-connected`, `syncFailure` and `push down` give the same levels as today.
- The connect action stays in its callout.

### Box half: `apps/deploy/site-messages/intake`

On the deployed site, two new things.

**1. `site_mail_sends`.** One row per email the site sends to its own address
(`CONTACT_EMAIL`, hello@):

- Columns: `id` (new id kind `msend`), `purpose` (`notify` | `canary`),
  `message_id` (the smsg, for `notify`), `created_at`, `send_state`
  (`NotifyState`), `send_error`, `sent_at`, `email_id` (Resend's), and the
  delivery facts `delivery` (`delivered | delayed | bounced | complained |
  suppressed | failed`), `delivery_detail` and `delivery_at`.
- The notify job writes one per notification it sends or finally fails.
- Every send is tagged in Resend (`tags: [{ name: "equin_send", value: id }]`,
  a new optional `ResendEmail.tags`). That lets a webhook name its row even
  before the send's answer was stored.

**2. The canary and the webhook.**

- **Canary job.** `site-messages.mail-check`, a scheduled `defineJob`
  (`0 */4 * * *`, `perWorktree: true` so it runs on a deployed release, and
  `not-configured` without a key).
  - It sends a marked email (`equin mail check <msend-id>`) through the same
    `sendOrRecord` path, from `NOTIFY_FROM` to `CONTACT_EMAIL`.
  - It goes to hello@ itself, so suppression of hello@ shows.
  - It is outside the notification's daily cap.
  - Documented exception to no-polling: no signal exists for mail that fails
    to arrive.
- **Webhook.** `POST /api/site-messages/resend-events` is public, and Svix
  signs it: an HMAC over `id.timestamp.body` with the `RESEND_WEBHOOK_SECRET`
  deploy secret, verified over the raw bytes before parsing, with a 5-min
  tolerance.
  - It maps `email.delivered`, `email.delivery_delayed`, `email.bounced`,
    `email.complained`, `email.suppressed` and `email.failed` onto the send
    row, matched by tag and then by `email_id`.
  - A newer event wins, and a terminal state is never overwritten by
    `delayed`.
  - For `notify`, it also stamps `site_messages.notify_delivery`,
    `notify_delivery_detail` and `notify_delivery_at`. Those are mirrored, so
    the Messages tab shows "bounced" instead of "sent".
  - Mail the site didn't tag (confirmations to visitors) is answered 204 and dropped.
- **Mirror set and retention.**
  - `site_mail_sends` is its own mirror set, read locally through a **sink**:
    one is kept for every deployment and the doorbell pulls it.
  - The table is `ExcludeFromChangeFeed`.
  - It has a 30-day retention.

### Local half: `apps/deploy/site-messages/mail-flow` (new, server + web)

- **Sink.** The sink of `site_mail_sends` upserts the local
  `site_mail_flow_sends` (by deployment).
  - A canary that newly reaches `sent` enqueues
    `site-mail-flow.canary-deadline` at `sent_at + 15 min` (keyed by id).
  - A send whose delivery newly turns `bounced`, `complained`, `suppressed`
    or `failed` files a `site-mail-delivery` report.
- **Arrivals.** A `MailRowDerivers.Deriver` with `summarized`, on `arrived`
  messages, matches the canary subject from `noreply@equin.ai`.
  - It records `site_mail_canary_arrivals` (canary id, mailbox `inbox | spam`,
    seen_at). That table is separate, because Gmail push may beat the mirror.
  - It enqueues `site-mail-flow.tidy-canary`, which archives and marks it read
    via `mailCache.apply`, so canaries stay out of the inbox.
- **Deadline job.** If no arrival is recorded and the Mail account is
  connected, it files `site-mail-canary-missing` and refreshes the routing
  facts. While the account is disconnected it files nothing: the state is
  *unknown*.
- **Routing facts.** `site-mail-flow.routing-check` runs hourly on main only,
  on a canary deadline, and from "Check now". It writes
  `site_mail_routing` (domain of `CONTACT_EMAIL`):
  - **MX** (`node:dns` `resolveMx`): Cloudflare when every host is
    `route*.mx.cloudflare.net`.
  - **SPF** (`resolveTxt`): includes `_spf.mx.cloudflare.net`.
  - **Cloudflare Email Routing** via `integrations/cloudflare`'s new
    `readEmailRouting(token, zone)`: settings, rules and catch-all. It
    resolves to a rule for the address (literal `to` or an enabled
    catch-all forward) and its destination. A token without the permission
    shows as `refused` with Cloudflare's words.
  - Broken MX or no route files a `site-mail-routing` report.
- **Live value.** `site-mail-flow.state` serves the latest canary and its
  arrival, the 7-day notify facts (delivered count and not-notified count
  since), and the routing facts.
- **Hops (web).** `site`, `resend`, `mx`, `routing` and `gmail` come from the
  pure `siteMailHops(state, mailAccount, now)`. `gmail` reads
  `mailAccountStatus`, so a disconnected Mail app gives *unknown*, never
  green. A `nextChangeAt` timer flips a canary to missing at its deadline.
- **Fix buttons** are links or endpoints that exist:
  - Open Cloudflare Email Routing / DNS (dash URLs).
  - Open Resend's suppressions or emails.
  - Open Spam (Mail app route).
  - Check now (routing-check endpoint).
  - Reconnect is the existing Gmail affordance.

Re-sending notifications and removing a suppression through Resend's API go
to Parking.

### CLI and docs

- **`deploy check-edge --mx cloudflare`.** It resolves the hostname's MX and
  fails unless the MX is Cloudflare Email Routing. The pure judge is shared:
  `isCloudflareEmailRoutingMx` in `integrations/cloudflare/core`.
- **The deploy CLI's CLAUDE.md checklist** gets an **Email Routing** step:
  - Enable Email Routing.
  - Verify the destination.
  - Rule hello@ (or catch-all **Enabled**).
  - Gmail filter `to:(equin.ai)` → Never send to Spam.
  - Token permissions `Email Routing Rules · Read` and `Zone Settings · Read`.
  - Resend webhook and its secret.
- The same step goes in the Cloudflare research doc.

## User steps (decisions in the final report)

1. **Resend:** add a webhook to `https://equin.ai/api/site-messages/resend-events`
   for the events `email.delivered`, `email.delivery_delayed`,
   `email.bounced`, `email.complained`, `email.suppressed` and `email.failed`.
   Copy its signing secret.
2. **Deploy → equin.ai → Secrets:** set `RESEND_WEBHOOK_SECRET` and approve it,
   then deploy.
3. **Cloudflare token** (Settings → Accounts → Cloudflare): add
   `Zone · Email Routing Rules · Read` and `Zone · Zone Settings · Read`.

## Verification

- **Unit tests:**
  - the Svix verify (a known vector)
  - the webhook mapping and ordering
  - the canary send
  - the sink (deadline enqueue, reports)
  - the deriver match
  - the MX/route judges
  - `emailFlow` focus/passed for every prototype state
  - the hop verdicts for each prototype state
- **DB tests:** the intake (sends, webhook updates).
- **Exhibits:** the Email row in each prototype state (`ok`, `spam`, `bounced`,
  `suppressed`, `missing`, `disconnected`, `delayed`), compared with the
  prototype.
- **Build:** the Email row is live (real facts: MX of equin.ai, Mail account).
