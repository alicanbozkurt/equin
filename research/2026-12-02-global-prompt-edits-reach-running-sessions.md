# Prompt edits reach running sessions

Task: task-1796172547-3h79wy (asked by the user, from task-1796169720-11bm6m).

## Context

An agent's equin system prompt (`SystemPrompt.Section`s: Mandate, Supervisor
prompt, Supervisor roles, Page instructions, Source page, Task tree) is
rendered at each **spawn** of its process
(`conversations/system-prompt/composer` → `composeSystemPromptAppend`).
After that it is fixed. A section's words are prompt fields in Settings →
Config (`promptField`), so when the user edits one (e.g. Supervisors →
Decisions prompt), a running agent keeps the old text until its next spawn.
Nothing tells the agent about the change.

Some changes already reach running agents. The mandate change notice and the
supervisor-roles listing notice re-render sections and type them into the
agent as an event turn (`change-notice`'s `sendSectionNotice`, through the
composer's `refreshSections`). A config prompt edit has no such path.

**What's wanted:** when a prompt changes, every running agent whose section
it changes gets the new version, once the user has stopped typing, and once
per conversation. This should hold for any config prompt, not only the
Supervisors ones.

### Why not the page-instructions gate itself

`agent-access`'s `admitWrite` hands edited instructions back *with the
result of a page write* (`<updated-instructions>`). It works there because
page instructions govern page writes. A supervisor prompt governs everything
the agent does, and a supervisor may go a whole session without a page
write, so piggybacking on writes would not deliver it. What we reuse from it
is the model: a per-conversation record of the version received, settle
before handing over, and mark delivered only once handed over.

### Incident note (open point)

`conversations_ext_system_prompt` on main shows conv-1795653794-h8y31i was
**re-spawned 2026-12-01 17:56 UTC**, before it opened dec-1796164684-ie3vy4
(22:38). That spawn rendered the Supervisor section from the config as it
was at 17:56. The transcript's only `prompt_snapshot`s are from the first
spawn (Claude Code doesn't write a new one on resume), and the supervisor
prompt itself came in a mandate-change notice on 11-26 01:31. If the
"exact URLs" edit landed before 17:56, this session had it, and the
decision's menu paths were the agent not following it, not this gap. The
logs don't give the edit time (the user layer only keeps the current
generation; Supervisors.jsonc was viewed on 12-01 around 01:54 UTC, which
suggests an edit then). This doesn't change the plan: the gap is real for
any session that isn't respawned. But the outcome report should say the
incident may not be explained by it.

## Design

### 1. The composer records the version each conversation holds

`SystemPromptSectionRecord` (system-prompt `core/system-prompt.ts`) only
records chars, for the context card. Add a separate field to
`conversationSystemPromptShape`:

- `held: jsonField(wholeRecord(sectionId → sha256 hex))`: the hash of each
  section's wrapped text **as the agent holds it now**. Its spawn writes
  every section. A notice that was handed over updates the sections it
  carried; a withdrawn section is removed. Default `{}`.
- `sections` keeps its meaning (what the spawn appended, for the context
  card).

Hash with `packages/string-hash` (`sha256Hex`, portable).

Rows written before this change have no `held` entries. A section missing
from `held` counts as **not known to be held at its current version**, so the
first prompt notice after deploy sends it (once) to agents spawned before.

### 2. `refreshSections` returns a delivery, like `renderForDelivery`

```ts
refreshSections(conversationId, pick, { onlyChanged: boolean })
  → { sections: SectionRefresh[]; markDelivered(): Promise<void> }
```

- Renders the picked sections, as today.
- `onlyChanged`: keep only sections whose hash differs from `held` (or are
  missing from it), plus withdrawn ones still in `held`.
- `withdrawn` is computed from `held`, not from the spawn record, so a
  section withdrawn once is not withdrawn again by every later notice.
- `markDelivered()` writes the new hashes (and removes withdrawn ids), one
  upsert. It is called only after the turn was submitted, as `admitWrite`'s
  `markDelivered` is.

`sendSectionNotice` (change-notice `send.ts`) gains `onlyChanged` in
`SectionNotice` and calls `markDelivered()` after `submitTurn` returns ok.
The mandate notice and the roles listing notice pass `onlyChanged: false`
(unchanged behaviour), so they now keep `held` accurate too.

### 3. The prompt-change notice (new job in change-notice)

`change-notice/server/internal/prompt-notice.ts`:

- **Trigger.** In `onAllReady`, `watchConfig` every registered descriptor
  holding a prompt field (`getAllDescriptors()` filtered by `isPromptField`
  over its fields). Skip the immediate first callback. Each change enqueues
  `promptChangeNoticeJob`. This is derived, not declared: any config prompt,
  present or future, is covered, with no list to keep up to date.
- **Settle.** `dedup: { key: () => "prompts", settle: { quietMs: 10_000,
  maxWaitMs: 120_000 } }`. This is the jobs queue's existing settle (the
  one `supervisor-roles.listing-notice` uses), set to the page gate's 10 s.
  The page gate's settle is a pull-time check on a block's last edit time
  (`instructionsQuietSeconds`) and can't apply to config files. The queue's
  settle is the push-side twin of that check, so this adds no new debounce.
  `maxWaitMs` only bounds a user who keeps typing for minutes. The run renders
  the config **as it is then**; the event carries no text, so only the
  settled version goes out.
- **Run.** For each `listActiveConversations()` conversation:
  `sendSectionNotice(c, { lead, pick: (s) => s.render !== undefined,
  onlyChanged: true, reconnectMcp: false })`.
  - `render` sections are exactly the prompt-backed ones (the type already
    separates them from data `listing` sections, see system-prompt
    CLAUDE.md). So the Task tree is never re-sent because a prompt changed.
  - `onlyChanged` means an agent that a changed prompt doesn't touch (a worker
    when the Supervisors prompt changed) gets nothing. An agent already
    holding the version (re-spawned since) gets nothing. A second run gets
    nothing. That is the "once per conversation".
  - An agent that isn't running gets nothing; its next spawn renders and
    records the current version.
- **Lead.** A new prompt field `promptChangedLead` in a change-notice
  `agent-instructions` config (registered server + web), default roughly:
  "The user just edited instructions in your system prompt. This is for
  your information only. It is NOT a request to act: follow them from
  here." `noticeText`'s fixed wording stays as is (existing).

### Side effects to accept

- Rendering the Page instructions section marks global cards delivered
  (`renderGlobalSection`). The notice re-renders it for every live agent, so
  if a card changed, it now arrives with the next prompt notice too. That is
  correct (the agent gets the current text) and rare.
- Agents spawned before this deploy get each prompt-backed section once on
  the first prompt edit after it (missing `held`). This is a one-off cost of
  roughly 3–7 KB per live agent.

## Files

- `plugins/conversations/plugins/system-prompt/core/system-prompt.ts`: `held`
  field on the shape.
- `plugins/conversations/plugins/system-prompt/plugins/composer/server/internal/compose.ts`:
  write `held` at spawn; `refreshSections` → delivery with `onlyChanged`,
  withdrawn from `held`, `markDelivered`.
- `plugins/tasks/plugins/orchestration/plugins/mandate/plugins/change-notice/server/internal/send.ts`:
  `onlyChanged`, mark after submit.
- `…/change-notice/server/internal/prompt-notice.ts` (new): watch + job.
- `…/change-notice/core/` (new): `agent-instructions` prompt config;
  server/web registration (web barrel new).
- `…/change-notice/server/index.ts`: register job, `onAllReady` watch,
  description; CLAUDE.md prose section.
- `plugins/tasks/plugins/supervisor-roles/machine/internal/listing-notice.ts`:
  pass `onlyChanged: false`.
- `plugins/conversations/plugins/system-prompt/CLAUDE.md`: "Stated bounds"
  says prompt edits now reach running agents.

## Verification

- Unit (`./equin test`): `refreshSections` with a fake section and the
  extension against the test DB: changed only, unchanged skipped, missing
  `held` sent, withdrawn once, `markDelivered` writes hashes; and the
  prompt-descriptor filter.
- End to end on this worktree's build: launch a supervisor task. Edit
  Settings → Config → Supervisors → Decisions prompt in several saves a few
  seconds apart. Check that exactly one event turn arrives about 10 s after
  the last save, carrying only the `supervisor-prompt` section with the new
  text. A second edit back gives one more. An interactive (non-supervisor)
  agent running alongside gets nothing.
  `query_db` on `conversations_ext_system_prompt.held` shows the hashes moved.
