# Prompt edits reach running sessions — v2

Supersedes v1 (`2026-12-02-global-prompt-edits-reach-running-sessions.md`)
after the incident was re-read. Task: task-1796172547-3h79wy.

## What actually happened

conv-1795653794-h8y31i was switched to Supervisor on 11-26 01:31 UTC. The
mandate change notice typed the Supervisor section (v1, no "exact URLs") into
its conversation, saying each `<equin-context>` **replaces** the one of the
same id. The user added the "exact URLs" line before 11-30 18:04
(conv-1796061872-19lzq2's first system prompt has it). The process restarted
2026-12-01 17:56 UTC with v2 in its system prompt (`agent.log`; the composer's
record moved then; today's `launch.json` holds v2). Asked on 12-02, the agent
quoted v1 "from the mandate-change event": the old notice kept overriding the
newer system prompt. So there were two gaps:

1. An edit never reaches a process that keeps running (v1's subject).
2. A notice outlives the process. After a restart, an older notice still
   overrides the fresh system prompt, and keeps doing so for good.

## Mental model

Per conversation and section, the composer records two versions (hashes):
`spawned`, what the last spawn's system prompt carries, and `noticed`, what the
latest notice still in its context carries. The agent follows `noticed ??
spawned`. A notice is sent only when the current version differs from that,
and the record moves once the turn is in, so each version arrives once.

| Moment | What happens |
|---|---|
| Prompt edit (any config with a `promptField`, settled 10 s by the jobs queue: the page gate's quiet, push-side) | every running agent gets the prompt-written sections it follows in another version |
| Spawn | `spawned` = new; `noticed` kept. If `noticed ≠ spawned`, emit `conversations.system-prompt.notice-stale`, and the current version is typed (held until the agent is up) |
| Compaction | notices are folded: `noticed` = null. Then what `spawned` carries in an older version is sent |
| Mandate change | restates every mandate section, as before, and now records what it sent |

- Only `render` sections (written from prompts) count as followed by notice. A
  `listing` (the task tree) is data as of when it was sent, so a restart's
  fresh tree is never stale.
- Rows from before this change (`held` empty) count as `unknown`. A restart
  treats mandate-following prompt sections as possibly noticed, and a prompt
  edit sends each running agent its prompt sections once.
- The notice's wording now says it replaces the section "until a newer version
  of it reaches you".

## Where

- `conversations/system-prompt/core`: `held` on the extension shape
  (server-only).
- `…/composer/server/internal/held.ts`: the pure decisions
  (`heldAtSpawn`, `owedSections`, `heldAfterNotice`, `heldAfterCompaction`),
  unit-tested. `compose.ts` uses them. `refreshSections` returns a delivery
  with `markDelivered`; `forgetNotices` for compaction. The notice-stale
  trigger event is in `tables.ts`.
- `tasks/orchestration/mandate/change-notice`: `typeSections` (all notices go
  through it), `prompt-notice.ts` (watch every prompt config → settled job;
  respawn job on the event; compaction contribution → job).
- `supervisor-roles` listing notice: `onlyChanged: true`.

Leads stay code constants beside the existing notice leads. Moving every
notice lead to a prompt config is a separate change.
