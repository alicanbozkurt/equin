# Declared scopes in the health report, and a grant that takes effect at once

## Context

Mail's sender pictures (`apps/mail/avatars`, 0dff4c99ca) need the Google
contacts scopes. On main they were never granted, and nothing told the user.
Gmail draws CJ Adams' photo; Mail drew initials.

Three causes:

1. **The Accounts health row only knows what was asked at runtime.**
   `permissions-health` reads central's `ungranted.main`, built from
   `scope-demand.ts`: the scopes main's token requests asked for since
   central started, kept in memory. The contacts sync asked at 16:05 and
   central restarted at 17:11, which erased the demand. The next ask is the
   daily cron at 04:23. A feature's permission should appear **when the
   feature lands**, not when it first runs. Each feature already says what
   it needs: `Auth.ScopeRequirement` (four contributors), today read only by
   the Accounts pane's `ScopeGrantNotice`.
2. **A grant reaches no consumer.** The OAuth callback (central) writes the
   account and notifies browser tabs (`authStateServed`). No server or
   machine code can observe it, so consumers wait for their next scheduled
   run: avatars at 04:23, a Drive backup on its next run, and so on.
3. **`otherContacts` is read without profile data.** By default People
   returns contact-source fields only, so a person the user wrote to has no
   profile photo. Pass `sources=READ_SOURCE_TYPE_CONTACT,READ_SOURCE_TYPE_PROFILE`.

The outcome: the Accounts row turns attention the moment a build carrying
a new `Auth.ScopeRequirement` loads. Granting from that row, or from
anywhere else, re-runs the consumers waiting on it, so pictures appear within
seconds.

## Design

### 1. Declared requirements feed the Accounts row (web, `auth` + `permissions-health`)

- The account's gap for main becomes **declared ∪ asked**:
  - **Declared:** every `Auth.ScopeRequirement` that is enabled.
  - **Asked:** central's `ungranted.main`, which stays as the net for a
    consumer that never declared its scopes.
  - Both are diffed with `missingScopes` (`auth/core`) against `account.scopes`.
- `useEnabled` is a hook per contribution, so the set can't be read in one
  hook. Follow the health report's own probe pattern
  (`health-report/web/components/status-probes.tsx`; also mail health's
  `hop-probes.tsx` + `internal/store.ts`):
  - `auth/web` gets `ScopeRequirementProbes`: one headless component per
    contribution. Each calls `useEnabled` unconditionally and publishes into
    a small store.
  - `useDeclaredScopes(providerId)` reads that store as a state:
    not-known-yet until every probe has published.
  - `ScopeGrantNotice` is rewritten to read the same store, so the pane and
    the row cannot disagree.
- `accountGaps` (`permissions-health/web/internal/gaps.ts`) takes the
  declared scopes and folds them into `main`, deduplicated. While the
  declared set is not known, the row is `unknown`, never `ok`.
- The sentence names the **feature** when declared (its `reason`): "Google
  doesn't grant: Contact photos as sender pictures in Mail". It falls back
  to scope labels for asked-only scopes.
- The remedy stays `AccountsReconnect` → `ConnectButton`. It already requests
  the granted+requested union, so one click grants everything missing.

### 2. A grant is a trigger event on the server the grant was made from

Central has no path into a worktree's database, and events are
per-database (`infra/events` `defineTriggerEvent`). Every grant goes through
`auth/web`'s `connect()`, which already receives the callback's result
(granted scopes, `notGranted`).

- `auth/server`:
  - Add `authScopesGranted = defineTriggerEvent({ name: "auth.scopesGranted" })`
    with payload `{ providerId, scopes }`.
  - Add `POST /api/auth/scopes-granted`, which emits it.
  - The endpoint asserts nothing beyond shape: consumers always ask central
    for a token, so a false claim costs one wasted run.
- `auth/web` `connect()`: on an `ok` result, call that endpoint on the tab's
  own server. This happens inside `connect()`, so every caller gets it: the
  Accounts pane, the health row's Reconnect, inline grant buttons.
- `apps/mail/avatars/machine`: add
  `Trigger({ on: authScopesGranted, do: mailAvatarsSyncContactsJob })`.
  The job is a singleton and re-reads its token, so a grant that doesn't
  cover the contacts scopes is a no-op run.
- Other consumers (Drive backup, Gmail push) can bind the same event later.
  Not in scope here; mention in their CLAUDE.md.
- Limitation, documented in `auth/CLAUDE.md`: the event fires on the server
  the granting tab is served by. A grant made from a worktree's tab reaches
  that worktree, not main. Main's consumers then catch up on their next run.
  - No flaw: central cannot write a worktree's database.
  - The real fix is a server-side subscriber to central's live values. That
    is a network primitive that doesn't exist yet; file it as a follow-up
    with the Follow ups supervisor.

### 3. `otherContacts` with profile data

`apps/mail/avatars/machine/internal/people.ts:117`: add
`sources: "READ_SOURCE_TYPE_CONTACT,READ_SOURCE_TYPE_PROFILE"`. Check
whether `readAllPages` needs the param repeated rather than comma-joined;
People takes `sources=A&sources=B`.

## Critical files

- `plugins/auth/web/slots.ts`, `auth/web/components/scope-grant-notice.tsx`,
  and a new `auth/web/components/scope-requirement-probes.tsx` + store
- `plugins/auth/web/connect.ts`
- `plugins/auth/server/index.ts`, plus a new event and endpoint (`auth/core` for
  the endpoint contract)
- `plugins/auth/plugins/permissions-health/web/internal/gaps.ts`,
  `use-accounts-health.ts` and `gaps.test.ts`
- `plugins/apps/plugins/mail/plugins/avatars/machine/index.ts` (Trigger) and
  `machine/internal/people.ts`
- CLAUDE.md of `auth`, `permissions-health` and `mail/avatars` (the mental
  model: declared at push, asked at runtime, grant event)

## Verification

- Unit tests:
  - `gaps.test.ts`: declared-only gap, asked-only gap, both deduplicated,
    unknown while declared is pending.
  - The probe store.
  - The people request carries both sources.
- On the worktree build:
  - The worktree's Google account is narrowed, so check the Accounts row with
    the browser MCP tools. It should name "Contact photos as sender pictures
    in Mail" right after load, with no avatar sync run.
  - Reload the page: the row is still there, with no runtime ask needed.
- Grant event: call `POST /api/auth/scopes-granted` on the worktree and check
  in `query_db` that `mail.avatars.sync-contacts` ran
  (`_event_emissions`, jobs table).
- After landing, on main:
  1. The user grants from the row.
  2. `mail_avatar_sync.outcome` goes to `ok`.
  3. `mail_avatar_contacts` fills.
  4. `adamscj@gmail.com` gets a `people` attachment within seconds.
