# Wake background Claude calls when quota is back

## Context

`heldAtClaudeLimit` (runtime-sdk) holds a background job's Claude call at a
usage limit by `ctx.sleep(resetsAt − now)`. A limit that lifts early (an
account switch, a new login, Anthropic resetting it) wakes nothing: on main,
2026-12-03, the weekly limit was full at 04:00 UTC (reset due Dec 4 07:00),
quota was back at 13:23 (week 1 %), and Mail sorting, task short titles,
icons… stayed asleep until the old reset. Mail rows read "sorting…" all along,
claiming work that was not happening.

Callers: mail sorting (model, model-new), task-title, supervisor-role icon,
page auto-icon, places Haiku picker, events URL extract, `runClaudePrint`'s
own docs. Auto-resume of stopped conversations has the same fixed-timer shape.

## Design

One signal, **quota available**, owned by `conversations/runtime-sdk` (it owns
the usage readings and `limitReached`).

1. **Event** `claude.quota-available` (`defineTriggerEvent<{ accountId }>`,
   no filters), in `runtime-sdk/server/internal/quota-event.ts`, registered
   in the server barrel.
2. **Emitter** (`machine/internal/quota-watch.ts`, started in `onReady`):
   re-judges the active account's `limitReached` on every usage-dir change
   (`acquireDirWatch`, as `claudeUsageServed` does), every Claude Code probe
   (`onClaudeCodeProbed`) and every accounts change (`watchClaudeAccounts`:
   a switch). Emits when it reads *not reached* and its last judgement was
   *reached* or none (boot: wakes waits left from a downtime; waiters
   recheck, so an extra emit is harmless). Coalesced.
3. **The hold waits on it**: `holdAtLimit` replaces `ctx.sleep` with
   `ctx.waitFor(claudeQuotaAvailable, { timeoutMs: untilReset(resetsAt),
   settled: { recheck: limit no longer reached } })`, then looks again. The
   reset time stays the bound (a reset passing writes no file).
4. **Auto-resume** also runs on it: a static `Trigger({ on:
   claudeQuotaAvailable, do: autoResumeJob })`.
5. **Visible**: `useClaudeQuota()` (runtime-sdk web) → loading / available /
   exhausted { resetsAt }, from `claudeUsage` + `claudeAccounts`. Mail's
   `SortingMark` shows **"waiting for quota"** while exhausted (tooltip: when
   it resets). Wording is the user's.

Not covered: a lift no reading sees (nobody runs an agent or probe) is still
woken only at the reset — reading usage on a timer would be polling. Jobs
already asleep on the old `ctx.sleep` wake at their old time.

## Files

- `plugins/conversations/plugins/runtime-sdk/server/internal/quota-event.ts` (new), `server/index.ts`
- `…/runtime-sdk/machine/internal/quota-watch.ts` (new), `limit-hold.ts` (+test), `machine/index.ts`
- `…/runtime-sdk/web/internal/use-claude-quota.ts` (new), `web/index.ts`
- `plugins/apps/plugins/mail/plugins/facts/web/components/fact-marks.tsx`
- CLAUDE.md of runtime-sdk, mail/facts

## Verification

- `limit-hold.test.ts`: a known limit waits on the event with the reset as
  timeout; recheck true resolves; an unplaced limit still throws.
- `./equin test` on runtime-sdk, mail/facts, mail/cache; `./equin build`.
