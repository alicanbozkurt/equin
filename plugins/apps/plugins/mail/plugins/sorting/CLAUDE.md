# mail/sorting

Mail v2 sorting: each received message is sorted ONCE into a bundle (Code,
Going out, Reading, Purchases, Money, Account & security, Social, Updates —
or a Gmail label acting as one) or as needing you. Design:
[`research/2026-12-01-apps-mail-v2-sorting-bundles.md`](../../../../../../research/2026-12-01-apps-mail-v2-sorting-bundles.md).
Built so far: design tasks 1 (the sort store and stage 1), 3 (stage 2:
the full read, the Haiku call, the facts, the health row) and 8's data
(`mail.upcoming`). The hold, the
Inbox fold and the cards are later tasks.

**Behind a switch**: Settings → Config → `mail-sorting` › enabled (off).
While off nothing is sorted and the thread fields are null and not offered
by the list, so Mail is unchanged.

## The sort (`core/internal/sort.ts`, tables in `server/internal/tables.ts`)

- **`mail_message_sorts`** (account, message): `state` (`sorting` |
  `sorted` | `failed`), `bundle` (a candidate while sorting), `needs` (null
  while sorting), `by` (`rule` | `memo` | `model`), `rule` (`user` or a
  built-in rule id), `sender_key`, `sorted_at`; stage 2's `queued_at`,
  `attempts`, `error`, `model`, `kind`, `fact` (`MailFact`), `links`,
  `needs_until`. The hold's `held_until` comes with task 4.
- **User data**, unlike the Mail cache: kept in backups and forks, keyed by
  the provider's account id with no foreign key (the cache's account row is
  dropped and re-made).
- **What is sorted** (`isSortable`): received mail outside Spam and Trash.
  Sent mail and drafts never.
- **Sender key** (`senderKeyOf`): `list:<List-Id's id>`, else
  `from:<address>` — what the memo and the user's rules are keyed by.

## Stage 1 (`stage1`, run by the deriver's `summarized`)

The cache calls every `MailRowDerivers.Deriver` with each summary it writes
(cache `upsertSummaries`: where new message ids first appear). For each
sortable message with no sort yet, in order, the first that decides:

1. the user's rule for its sender (`mail_sender_rules`, "Always for this
   sender", written by a later step) — sorted, bundle and needs;
2. the most specific built-in rule (`MailSorting.Rule`, data; an address
   beats a list beats a longer domain, ties by id) — sorted needing nothing,
   unless it expects a fact (`extract`) or relays people's messages
   (`relaysPeople`), then left `sorting` for stage 2 with its bundle as
   candidate;
3. the sender memo (`mail_sender_memo`, written by stage 2) once
   `MEMO_AGREE_MIN` (2) model sorts agreed — sorted if the sender is plain
   (never needed you, never carried a fact), else a candidate;
4. otherwise `sorting`, no candidate. A likely person is never decided here.

A **label** is not stage 1's: the bundle a label gives is derived at read
time (`threadLabelBundle`) from the thread's labels and the `mail-bundles`
setting (labels are bundles by default; a label's own switch, else its
nearest ancestor's), so a toggle re-folds every row with no write. The
bundle is the topmost bundled label on the path (Work/Project A folds into
Work); of several labels, the shallowest, then by name.

## The thread fields (`threadDerived`, the deriver's `rows`)

`mail.threads` rows carry `bundle`, `needsYou`, `sortState` (cache
`MAIL_DERIVED_COLUMNS`), from the thread's received messages, newest first:
`sortState` sorting while the newest has no sorted sort; `bundle` a bundled
label first, else the newest sorted message's; `needsYou` the newest sorted
message's. A thread with only sent mail or drafts has none. A filter on them
is the cache's local residual (cache CLAUDE.md, "Derived columns").

Settings changes (`mail-sorting`, `mail-bundles`) re-read every open window
(`mailCache.derivedChanged`).

## Stage 2: the full read and the model (`machine/`, `server/internal/stage2.ts`)

- **The full read is the cache's enricher** `sorting` (`machine/internal/enricher.ts`):
  wanted by a thread whose `sortState` is `sorting` (the enricher contract's
  `wants(summary, derived)`), so it is read in full ONCE, in the cache's
  order (rows on screen first, speculative priority), into the reader's body
  store. Its `derive` runs stage 1 on any message with no sort yet (read
  before sorting was on), then sets `queued_at` on each sortable message
  still `sorting` and kicks the job. Its stored result (`{ queued }`) is what
  keeps the thread from being read again; a reply re-derives it.
- **The model call is the job `mail-sorting.model`** (`machine/internal/model-job.ts`,
  `seconds`, one settled key — 3 s quiet, 15 s at most — and `serial`: a
  batch fills while the enrichment run queues threads, and two runs never
  take the same messages; before, an enqueue per thread ran in parallel and
  sent one message up to 6 times): one batch per run, the longest-queued first, up to
  `MODEL_BATCH_MAX` (8) messages of one account; a run that left some
  queued enqueues the next. Each message's content comes from
  `mailCache.threadContent` (the stored body; re-read at speculative
  priority if the byte budget evicted it); a thread gone drops its sorts,
  Mail unable to read (offline, not connected) stops the drain until its
  next kick. Only the account Mail serves is taken (`nextBatch`): another
  account's queue waits for it. Haiku, no tools,
  `runClaudePrint({ output: ModelAnswerSchema })`.
- **What the model reads** (`server/internal/model-input.ts`, pure): From,
  whether the mail was sent to / cc'd to the user, Subject, the date as a
  clock face in the user's zone with its weekday, the list headers, Gmail's
  tab, the text part cut of quoted history and signature (≤ 6,000
  characters), and the message's own https links by number. The mail is
  data in a fenced JSON block; a card's link is picked by number from that
  list, never typed. A rule's bundle (a built-in rule expecting a fact) is
  given as decided.
- **Facts** (`core/internal/fact.ts`): one discriminated union on `kind`
  (code, bill, renewal, deadline, event, booking, offer, delivery, receipt,
  pr, alert), made by ONE factory over the time field's type — the model
  answers clock faces (`{ date, time?, zone? }`), the store holds instants
  (`storedFactOf`, through `packages/wall-clock`, the user's own zone when
  the mail names none — the backend runs on their computer). A time that is
  no instant makes the answer unusable, never stored half-right.
  `needs_until` is a code's expiry: the thread's `needsYou` turns false past
  it (read at read time; the job that re-files it on time is task 7).
- **After an answer** (`writeOutcomes`, one transaction): the sort
  (`by: model`, or `rule` when a rule chose the bundle), then the sender
  memo — the same bundle adds one to `agree_count`, another starts it over
  at 1; `ever_needs` / `ever_fact` OR in. A rule's sort teaches only those
  two. Then the threads are notified (`mailCache.derivedChanged`).
- **Claude unavailable**: stage 1 keeps sorting. Claude Code not ready
  (`checkLaunchReadiness`) stops the drain with no attempt spent;
  `onClaudeCodeReady` re-queues every `failed` message (attempts reset) and
  restarts it. A usage limit is waited out by `heldAtClaudeLimit`. A call
  that fails counts an attempt on each message and throws (the job's own
  retries, a bound around a third party): `failed` after
  `CALL_FAILURES_MAX` (3). An unusable answer (outside the schema,
  `ClaudeOutputError`, or none for a message) is not retried by the job:
  `failed` after `OUTPUT_FAILURES_MAX` (2). A `failed` message still reads
  "sorting" (it stays in the Inbox), its reason in `error`.
- **The health row "Mail sorting"** (web, `mail-sorting.status` — served
  from the counts and the drain's own last reading of Claude Code (the job
  asks before each call; a probe answering ready clears it — the loader
  never probes: it re-runs on every probe, so a probe from it looped while
  signed out), notified by every run of the job, a reading that moved and
  the switch): absent while off; attention
  while Claude Code cannot run and mail waits, while a message has waited
  over 5 minutes, or while some failed; in progress while mail waits; ok
  with the day's model sorts.
- **The thread fields** gain `kind`, `when` (`factWhen`: a start, a due
  date, an expiry, an ETA) and `fact` (carried) from the newest sorted
  message with a fact.

## Upcoming's data (`mail.upcoming`, `server/internal/upcoming.ts`)

Design task 8. `mailUpcoming` (core) is an external `all` collection: every
`sorted` sort whose fact is dated and of an Upcoming kind (`UPCOMING_KINDS`:
event, booking, deadline, bill, renewal, delivery — never an offer, a code, a
receipt), of an account the Mail cache holds, joined in JS with its cached
thread (`upcomingRows`, pure): its sender, whether it is out of the Inbox
(`done`), unread; a message in Spam or Trash, or gone from its cached thread,
is left out; an evicted thread leaves the row with no sender and `done` null.
Kept from a day before now (`UPCOMING_PAST_MS`): the view's locked rule (on
or after Today, in the browser's day) decides what shows. Re-read on every
`onMailThreadsChanged` (a sort's answer notifies its threads; a triage op, a
sync step) — no clock on the server. Drawn by `mail/upcoming`.

## Built-in rules (`plugins/rules`)

`MAIL_BUILT_IN_RULES` (core), contributed as `MailSorting.Rule`s: senders
seeded from the 90-day audit's top domains, only those whose mail is one
kind every time. Its test keeps ids unique and no domain or address claimed
twice. A rule for a sender that relays people's messages (LinkedIn's
`hit-reply@`) says `relaysPeople`: its bundle is decided, whether it needs you
is the model's — a rule never hides a person (the linkedin.com domain rule
sorted two relayed intro emails as Social on the real account, 2026-12-01).

<!-- AUTOGENERATED:BEGIN — do not edit; regenerated by `./equin build` -->

## Plugin reference

- Description: Mail v2 sorting, browser half: registers the mail-sorting switch (off until the Inbox's bundles land) and the mail-bundles setting (labels as bundles, per label) for Settings → Config, and the health report's Mail sorting row (absent while off; attention while Claude Code cannot run and mail waits, a message has waited over 5 minutes, or some could not be sorted; in progress while the model sorts). Mail v2 sorting, server half: the mail_message_sorts, mail_sender_memo and mail_sender_rules tables (user data, kept in backups and forks), the MailSorting.Rule slot for built-in sender rules (data), and the Mail cache's row deriver — stage 1 on every summary the cache reads (each received message outside Spam and Trash sorted once from the user's rule for its sender, the most specific built-in rule or a settled sender memo; otherwise left sorting for stage 2) and the Bundle / Needs you / Sorting columns of every thread row (a bundled Gmail label first, else the newest sorted message's bundle). And mail.upcoming: the dated things in the sorted mail (a booking, an invitation, a deadline, a bill or renewal with its date, a delivery with its ETA — never an offer), each with its cached message's sender and whether it is Done, soonest first, re-read on every change the Mail cache announces. All behind Settings → Config → mail-sorting (off), with the mail-bundles setting for which labels act as bundles.
- Web:
  - Contributes:
    - `ConfigV2.WebRegister` "mail-bundles"
    - `ConfigV2.WebRegister` "mail-sorting"
    - `HealthReport.Row` "Mail sorting"
  - Uses:
    - `config_v2.ConfigV2`
    - `network/live.useLive`
    - `primitives/relative-time.useNow`
    - `shell/health-report.HealthReport`
- Server:
  - Contributes:
    - `ConfigV2.Register` "mail-bundles"
    - `ConfigV2.Register` "mail-sorting"
    - `mail.row-deriver` "Sorting"
    - `resource.declare` "mail-sorting.status"
    - `resource.declare` "mail.upcoming"
    - `resource.declare` "mail.upcoming:rows"
    - `mail.enricher` "Sorting"
  - Uses:
    - `apps/mail/cache._mailAccounts`
    - `apps/mail/cache._mailMailboxes`
    - `apps/mail/cache._mailThreads`
    - `apps/mail/cache.defineMailRowDeriver`
    - `apps/mail/cache.mailCache`
    - `apps/mail/cache.MailRowDerivers`
    - `apps/mail/cache.onMailThreadsChanged`
    - `config_v2.ConfigV2`
    - `config_v2.getConfig`
    - `config_v2.watchConfig`
    - `database.db`
    - `database/derived-updated-at.derivedUpdatedAt`
    - `database/derived-updated-at.deriveUpdatedAt`
    - `database/sql-column.parsedJson`
    - `database/sql-column.parsedText`
    - `database/sql-projection.nullable`
    - `network/live.serveCollection`
  - DB schema: `plugins/apps/plugins/mail/plugins/sorting/server/internal/tables.ts`
  - Exports (values):
    - `_mailMessageSorts`
    - `_mailSenderMemo`
    - `_mailSenderRules`
    - `MailSorting`
  - Resources:
    - `mail-sorting.status` (push, notified)
    - `mail.upcoming` (keyed)
    - `mail.upcoming:rows` (keyed, point)
- Machine:
  - Uses:
    - `conversations/runtime-sdk.heldAtClaudeLimit`
    - `network/live.serveValue`
  - Register: `defineJob('mail-sorting.model')`
- Core:
  - Uses:
    - `apps/mail/provider.roleMailboxId`
    - `config_v2.defineConfig`
    - `fields.nullable`
    - `fields/bool/config.boolField`
    - `fields/date/config.dateField`
    - `fields/json/config.jsonField`
    - `fields/text/config.enumTextField`
    - `fields/text/config.textField`
    - `network/live.liveCollection`
    - `network/live.LiveRowsCollection`
    - `network/live.liveValue`
    - `packages/wall-clock.wallClockToInstant`
    - `ui/icons.IconRef`
    - `ui/icons.symbol`
  - Exports (types):
    - `MailBundle`
    - `MailBundleId`
    - `MailBundleSettings`
    - `MailFact`
    - `MailFactKind`
    - `MailFactLink`
    - `MailLinkAction`
    - `MailMessageSort`
    - `MailMoney`
    - `MailSenderMemo`
    - `MailSenderRule`
    - `MailSortBy`
    - `MailSortingStatus`
    - `MailSortRule`
    - `MailSortRuleMatch`
    - `MailSortState`
    - `MailUpcomingRow`
    - `ModelFact`
    - `ModelWhen`
    - `UpcomingKind`
  - Exports (values):
    - `factNeedsUntil`
    - `factWhen`
    - `instantOfWhen`
    - `isSortable`
    - `isUpcomingFact`
    - `labelBundle`
    - `labelIsBundled`
    - `labelOfBundle`
    - `listIdOf`
    - `MAIL_BUNDLE_IDS`
    - `MAIL_BUNDLES`
    - `MAIL_FACT_KINDS`
    - `MAIL_FACT_LINKS_MAX`
    - `MAIL_LINK_ACTIONS`
    - `MAIL_SORT_BY`
    - `MAIL_SORT_STATES`
    - `mailBundlesConfig`
    - `MailFactLinkSchema`
    - `MailFactSchema`
    - `MailFactTimeError`
    - `mailSortingConfig`
    - `mailSortingStatus`
    - `MailSortingStatusSchema`
    - `mailUpcoming`
    - `matchRule`
    - `MEMO_AGREE_MIN`
    - `ModelFactSchema`
    - `ModelWhenSchema`
    - `ruleMatches`
    - `senderKeyOf`
    - `SORT_WAIT_ATTENTION_MS`
    - `stage1`
    - `storedFactOf`
    - `threadDerived`
    - `threadLabelBundle`
    - `UPCOMING_KINDS`
    - `UPCOMING_PAST_MS`
    - `upcomingTitle`
- Cross-plugin:
  - Imported by:
    - `apps/mail/sorting/rules`
    - `apps/mail/threads`
    - `apps/mail/unsubscribe`
    - `apps/mail/upcoming`
- Sub-plugins:
  - **`rules`** — Mail sorting's built-in sender rules, as MailSorting.Rule data: well-known senders (GitHub and npm to Code, social networks to Social, banks to Money, ticketing to Going out, Google's sign-in alerts…

<!-- AUTOGENERATED:END -->
