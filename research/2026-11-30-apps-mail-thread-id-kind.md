# Mail threads get a `thread-…` id kind

## Context

Mail thread ids are the provider's own ids, passed through unchanged:
`/mail/thread/1a22d5390372e40b`. `plugins/ids` covers only ids equin mints, and
it recognises three bodies: a stamp, a uuid, or 32–64 hex characters. So a mail
thread named in a task, a transcript or a page is plain text, never a chip that
opens it.

The user picked `thread-<provider id>`, e.g. `thread-1a22d5390372e40b`.

- **No account part.** v1 has one account (`mail_accounts.id = "primary"`).
- **Cross-account collisions are negligible for Gmail.** A Gmail id is 44 bits
  of epoch milliseconds followed by 20 low bits.
- **A later multi-account lookup** searches every account and fails loudly on
  an ambiguous id.

Outcome: one public id per thread (the URL, the row key, the live params, the
chips), recognised everywhere ids are.

## Design

### 1. `plugins/ids`: an `external` shape

`plugins/ids/core/internal/id-kind.ts`:

- Add `IdShape | "external"`. An `external` kind declares the bodies it
  accepts: `body: string`, a regex source asserted at define time to be
  anchored-safe, with no `^`, no `$` and no capture groups.
- `bodyFor(shape, body)` returns ONLY the declared body for `external`, not the
  generic stamped and uuid bodies, so the kind's pattern is exactly what its
  providers mint.
- `mint` is absent on an external kind. Make `MintFn<"external">` resolve to
  `never` so the type rejects calls, plus a throwing stub in case of a cast.
- `stampedAtMs` returns `undefined`, as it already does for other non-stamped
  bodies.
- `key` / `parse` / `schema` are unchanged.
- Tests: an `external` describe block in `id-kind.test.ts`. It covers is,
  parse, pattern, the inline boundary, mint absent at the type level, and a body
  with a group being refused.
- Update the shapes table in `ids/CLAUDE.md`: "`external`: no mint; the body is
  someone else's id, declared as a closed regex".

### 2. The kind: `threadIdKind` in `mail/provider/core`

The contract owns `ThreadId`, so it owns the kind:

```ts
export const threadIdKind = defineIdKind({
  prefix: "thread", label: "Mail thread", shape: "external",
  // Closed list, one entry per provider's thread-id grammar:
  //   gmail — 12–16 lowercase hex (64-bit, leading zeros dropped on old ids)
  //   local — a uuid
  body: `[0-9a-f]{12,16}|${UUID_BODY}`,
});
export type ThreadId = IdOf<typeof threadIdKind>;
```

- The hand-rolled `ThreadId` brand and `threadId(s)` cast in
  `provider/core/internal/ids.ts` go away. `ThreadId` becomes the kind's type,
  so a raw Gmail id no longer type-checks where a `ThreadId` is expected.
- `IdKinds.Kind({ kind: threadIdKind })` is registered in `provider`'s web and
  server barrels, which satisfies `ids:kind-both-runtimes`.
- A new provider adds its grammar to the body list. That is plain data in
  `core`: the list is closed, and per the design rules plain data beats a slot
  here.

### 3. The id is the public one everywhere; providers translate at their edge

`ThreadId` is `thread-…` throughout Mail: the cache, the live values, the
route, the row keys, compose and attachments. Only a provider sees its native
id.

- **Gmail** (`providers/gmail/server/internal/provider.ts`, about 5 sites): one
  pair of helpers.
  - `toThreadId(gmailId)` wraps the raw id as `threadIdKind.parse("thread-" + gmailId)`,
    which fails loudly if Gmail ever changes its grammar.
  - `gmailThreadId(id)` strips the prefix on the way out. Every `threadId(m.threadId)`
    site and every API call that takes a thread id goes through these helpers.
- **Local** (`providers/local/server/internal/provider.ts:390, ~466`): it
  already mints `thread-<uuid>`. Mint it through a local helper that returns
  `ThreadId` (by parse), so the mint and the kind can't drift.
- **Cache.** The id is opaque to the cache, so no code change. A data migration
  deletes the `mail_*` cache rows: the old raw ids would miss. It is a cache, so
  it refills on the next open. The migration deletes `mail_accounts` and lets
  the cascade clear the rest, so the change cursor resets too.
- **Compose** (`compose/server/internal/tables.ts`: `thread_id`,
  `provider_thread_id`, `sent_thread_id`): a data migration with
  `set x = 'thread-' || x where x is not null and x not like 'thread-%'`.
  Drafts and the outbox are user data, so they must not be dropped.
- **Route** (`shell/core/app.ts`): the `thread/:threadId` segment is unchanged.
  The pane parses the param with `threadIdKind.key()`, the lookup boundary. An
  old bookmarked `/mail/thread/1a22…` then shows the reader's existing `gone`
  state.
  - Better: the pane's `useParams` upgrades a bare id matching the Gmail body
    to `thread-<id>`, as `legacyBareUuid` does for uuids. That needs a small
    `legacyBare: true` option on an external kind (`key`/`parse` prepend the
    prefix when the bare body matches). It is cheap and keeps old links and
    open tabs working, so it is included.
- **Live params.** `mail.thread`, `mail.message`, `mail.thread-enrichment` and
  the attachment and inline-part endpoints take `threadIdKind.schema` /
  `.key()` at their boundary instead of a free string.
- **Demos.** `website/.../story/core/internal/mail.ts:67` mints
  `mthread-demo01…`. Change it to `thread-000000000000d001…`, which is valid
  Gmail-shaped hex. Update `website/.../apps/core/demo-places.ts:47` to match.
- **Fixtures, the fake provider and tests:** update the thread ids to the new
  form (`mail/fixtures/core/internal`, `provider/server/testing/fake-provider.ts`,
  and the tests listed under Verification).

### 4. The chip: `mail/plugins/thread-chip`

A new sub-plugin, following the `active-data/report` family:

- **web**: `idChip({ presenter: { kind: threadIdKind, icon: symbol("mail"),
  useReferent, usePane }, surfaces })`.
  - `useReferent(id)` reads `useLive(mailThread, { id })`. `found` is the
    subject, the `gone` refusal is `missing`, and `not-connected` /
    `provider-not-chosen` is `failed`.
  - `usePane(id)` is `paneTarget(mailThreadPane, { threadId: id })`, so the
    thread opens as a column beside the text. The pane already declares its
    `app`, so Expand opens it in Mail.
- **server**: `idChipServer({ kind: threadIdKind, surfaces, resolve })`.
  `resolve` calls a new `mailCache.threadTitle(id)` (cache engine, exported
  from `cache/server`):
  - Read the cached summary by `(account().id, id)`. If no summary is cached,
    fetch only its metadata from the provider (`currentSummary`, not
    `thread()`), so there is no open-tracking, no prefetch and no body fetch.
  - Return `{ found, title }`, or `{ found: false }` when the provider says the
    thread is gone.
  - Not connected throws, which is a failure, not a missing thread.
- **Surfaces**: `["transcript"]` first, with the same surface list as `report`.
  Page documents need `live` wiring and can follow.
- **Multi-account (later, not built now).** `threadTitle` / `thread` will
  search every connected account and throw an `AmbiguousThreadIdError` naming
  the accounts when more than one has the id. The code comment says so where
  `account()` is called. Today `account()` is single by construction.

## Not changed

- `MessageId` / `DraftId` stay provider-opaque. They have no chip use yet.
- No account in the id.

## Verification

- `./equin test plugins/ids plugins/apps/plugins/mail plugins/active-data` covers:
  - the id-kind tests for the external shape;
  - Gmail and local provider tests;
  - `cache/server/internal/engine.test.ts`;
  - `compose` outbox and reply tests;
  - `fake-provider.test.ts`.
- `./equin check ids:prefix-unique ids:kind-both-runtimes ids:presenter-has-referent ids:pk-declared`, then a full `./equin check`.
- `./equin build`. On the worktree build, with the Gmail account connected:
  - Open a thread. The URL reads `/mail/thread/thread-<hex>` and the reader loads.
  - Open the old `/mail/thread/<hex>` form. It upgrades and loads.
  - A draft saved before the migration still replies into its thread.
- A chip: in a conversation on the worktree, an agent message containing
  `thread-<hex>` renders as a chip titled with the subject. Clicking it opens
  the reader column. `register_before_after` for the URL and the chip.
- Prose false positives: `thread-pool` and `main-thread-stall` render as plain
  text. Add these as cases in the id-chip pattern test.
