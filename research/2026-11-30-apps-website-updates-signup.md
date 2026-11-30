# Website: get product updates and news (email signup)

## Context

Visitors of equin.ai have no way to hear about equin later except Discord /
GitHub. The user asked for a "keep in touch" form so people can get updates.
Agreed in prototype `proto-1795719936-431rr5` (files `updates.js`, the tail of
`shell.css`, the `c-opt` box in `index.html`):

- **Footer, every page** (not the demo): an inline field on the left, right
  after the wordmark, the same 40px height as the GitHub/Discord rings.
  Placeholder `you@example.com`, button **Subscribe**. On a phone it takes its
  own full-width line under the wordmark.
- **Homepage Try it band only**: under Open the demo / Download, set apart by a
  short rule and 56px, label "Get product updates and news", the field drawn
  quiet (panel-filled button, never the white CTA fill).
- **One step, no confirmation email.** After Subscribe: "✓ Thanks for
  subscribing, <email>!" with a **Use another address** link that brings the
  empty field back.
- **Get in touch form**: a "Send me product updates and news" checkbox; when
  ticked, Message sent adds "You're also subscribed to product updates and
  news."

Decisions taken with the user: subscribers are visible in v1 as a
**Subscribers tab in the Deploy app** (like Messages); emails will later be
sent by **our own broadcast through Resend** with our own unsubscribe link — so
v1 stores an unsubscribe token now. Sending itself is phase 2 (a follow-up
task), not this change.

Precedent followed throughout: the contact form's backend
`apps/deploy/site-messages` (`intake` ships on the box, `inbox` in the local
deploy app, joined by a table-mirror set).

## Plan

### 1. Share the visitor-abuse rules — `apps/deploy/plugins/visitor-guard` (new)

`site-messages/intake/server/internal/{rate-limit,ip-hash,classify}.ts` are
exactly what the signup needs. Move them instead of copying:

- `core`: `RateWindow`, `rateDecision` (pure), `MIN_HUMAN_ELAPSED_MS`,
  `VisitorSpamReasonSchema` (`honeypot | too-fast | bot-user-agent`).
- `server`: `ipHash(db, ip)` over its own one-row salt table
  `visitor_guard_salt` (declared `NeverMirrored`), `classifyVisitor({ honeypot,
  elapsedMs, userAgent })` (uses `analytics/host-only`'s `isBotUserAgent`).
- `site-messages/intake` switches to it; its `site_messages_salt` table is
  dropped (build generates the migration). Cost: existing rate windows restart
  once at deploy (they are ≤ 24 h). Its tests move with the code.

### 2. Store subscribers on the box — `apps/deploy/plugins/site-subscribers/plugins/intake` (new)

Mirrors `site-messages/intake`; read its CLAUDE.md for the shape.

- **Table `site_subscribers`**: `id` (new id kind `sub`), `created_at`,
  `email` (trimmed, lower-cased), `source` (`footer | home | contact`), `host`,
  `page`, `ip_hash`, `verdict` (`accepted | spam`), `spam_reason`,
  `unsubscribe_token` (32 random bytes hex, for phase 2's link),
  `unsubscribed_at` (null; phase 2 sets it). Partial unique index on `email`
  where `verdict = 'accepted'`. `ExcludeFromChangeFeed` (public writes, nothing
  live on the box). Spam swept after 30 days (`defineRetention`, as messages).
- **Endpoint `POST /api/site-subscribers`**, `access: { public: … }`,
  `capBodySize` (2 KB). Body (zod, `core`): `email` (≤ 254, valid), `source`,
  `honeypot`, `elapsedMs`, `host`, `page` (collect's schemas, as messages).
  Answers `{ kind: "subscribed" } | { kind: "rate-limited", retryAfterS }`.
- **Rules**: rate limit 3 / 10 min and 10 / day per `ip_hash` under an
  advisory lock (as messages); spam stored and still answered `subscribed`.
  An address already subscribed answers `subscribed` and changes nothing; one
  that unsubscribed is re-subscribed (`unsubscribed_at = null`). The answer
  never says which, so the form cannot test whether an address is on the list.
- **No email is sent** in v1 (the user dropped the confirmation), so the form
  can't be used to mail strangers.
- **Mirror set `site_subscribers`**, `omit: [ip_hash, unsubscribe_token]` —
  both stay on the box.
- **`web`**: `useSubscribe()` (like `useSendSiteMessage`). Importing this barrel
  is what puts the server half into the `website` composition.

### 3. See them in Deploy — `apps/deploy/plugins/site-subscribers/plugins/list` (new)

A trimmed copy of `site-messages/inbox` (no seen mark, no row detail):

- Live window collection over the site-mirror copy (`readSiteMirror`, keyset
  `created_at, id`), `count: true`, scoped per deployment.
- **Subscribers tab** on the site's page: a DataView (`deploy.site-subscribers`;
  views Subscribed / Unsubscribed / Spam) with email, source, page, subscribed.
- **Overview card**: the count and the newest three.
- Shown only when the deployment's closure contains the intake (the inbox's
  `useDeploymentShips` gate), behind the same copy gate (`use-messages-copy`
  pattern, `MirrorFreshness`).

### 4. The field — `apps/website/plugins/subscribe` (new, web only)

- `<SubscribeField source placeholder tone>`: one rounded field + Subscribe
  (`Button`, auto-pends), enabled only for a valid address; honeypot +
  `elapsedMs` as the contact form does (`landing/contact/internal/draft.ts`).
  States: field → **subscribed** ("✓ Thanks for subscribing, **<email>**!" +
  Use another address, which refocuses the empty field) → rate-limited / failed
  said inline, the typed address kept. Tokens only (no hard-coded colour), per
  the website theme rule. `track("<source>_subscribe")`.
- **Footer**: new `Website.FooterLead` render slot in
  `shell/web/slots.ts`, rendered by `WebsiteFooter` right after the wordmark
  (leading side of the `Cluster`); `subscribe` contributes the footer field
  (`source: "footer"`). The shell never names the plugin.
- **Homepage**: `landing/try`'s `TrySection` renders, for `placement="home"`
  only, a rule + "Get product updates and news" + `<SubscribeField source="home">`
  under the buttons (imports `subscribe`'s web barrel). Page-end bands stay as
  they are.
- **Get in touch**: `landing/contact/contact-reach.tsx` gets the checkbox
  (`ui-kit` Checkbox) beside Cancel. Once the message answers `sent`, a ticked
  box calls `useSubscribe()({ source: "contact", email: replyTo, … })`; the sent
  note adds "You're also subscribed to product updates and news." — or says
  inline that the subscription failed (the message itself was sent).

### 5. Privacy page

`website/pages/privacy/web/components/privacy-policy.tsx`: add what is stored
for updates (the address, where it was entered, a salted IP hash for abuse
limits), that it is used only for equin's product updates, and how to leave
(the unsubscribe link in every email, or writing to `CONTACT_EMAIL`).

### Phase 2 (follow-up task, filed after this lands)

Broadcasts: write an update in the Deploy app, send it to the box over a
host-only endpoint, a `defineJob` per subscriber sends it through
`integrations/resend` with `List-Unsubscribe` + a one-click
`GET /api/site-subscribers/unsubscribe?token=…` page; caps and a send log like
`notify.ts`.

## Files

- New: `plugins/apps/plugins/deploy/plugins/visitor-guard/`,
  `plugins/apps/plugins/deploy/plugins/site-subscribers/{,plugins/intake,plugins/list}/`,
  `plugins/apps/plugins/website/plugins/subscribe/`,
  `config/apps/deploy/site-subscribers/list/` (views).
- Changed: `site-messages/intake/server/internal/{intake,routes,tables}.ts`
  (use visitor-guard), `website/plugins/shell/web/{slots.ts,components/website-footer.tsx}`,
  `website/plugins/landing/plugins/try/web/components/try-section.tsx`,
  `website/plugins/landing/plugins/contact/web/components/contact-reach.tsx`,
  the privacy policy component, the CLAUDE.md of each touched plugin.

## Verification

- `./equin test plugins/apps/plugins/deploy/plugins/visitor-guard plugins/apps/plugins/deploy/plugins/site-messages plugins/apps/plugins/deploy/plugins/site-subscribers plugins/apps/plugins/website`
  — moved rate-limit/classify tests; a `site-subscribers.db.test.ts` (stored,
  duplicate answers subscribed with one row, re-subscribe, spam stored, rate
  limit); the mirror set omits `ip_hash` and `unsubscribe_token`; a jsdom test
  of `SubscribeField` (disabled → pending → thanks with the address → Use
  another address) and of the contact checkbox.
- `./equin check` (boundaries: the shell renders a slot, never `subscribe`).
- `./equin build --composition website`, then on this build: subscribe from the
  footer and the homepage, a duplicate, the contact checkbox; `query_db` shows
  the rows; phone width checked; `register_before_after` for the footer and the
  Try it band against the prototype.
- Deploy app on this worktree: the Subscribers tab lists the rows once the
  mirror copied (against a local deployment of the website composition).
