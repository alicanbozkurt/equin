# `handoff` for every supervisor

> Superseded the same day by [`2026-11-30-tasks-unified-handoff-new-task.md`](2026-11-30-tasks-unified-handoff-new-task.md): a hand-off always continues in a new task.

## Context

`handoff` (1a12773f8b, 1db72539f7) lets a supervisor hand its work to a fresh
session when its context fills with finished work. It is gated on
`granted(supervisorRole)`, a grant only the `supervisor-role` mandate gives
(role sessions launched from the Supervisors pane). An ad-hoc supervisor (the
Supervisor launch option or `become_supervisor`, plain `supervisor` mandate —
e.g. the mail rebuild, task-1795696085-h3dxle) never sees the tool, and its
only way out of a full context is `compact_context` or `exit_clean` (which
loses everything). The user: every supervisor should have handoff.

The role path cannot simply be widened: its "next session" is a NEW root task
the role owns (`openRoleSession`), and an ad-hoc supervisor has no role to
own one. For it, the natural successor is a **fresh conversation on the same
root task, same attempt**: the tree, decisions, ownership and worktree stay
where they are.

## What already works for a fresh runner on the same attempt

(Traced; file refs relative to repo root.)

- `createConversation({ attemptId, prompt, model })` on an attempt with no
  open runner makes the new conversation **run the task** (`mandateRef`
  NULL, `plugins/conversations/server/internal/lifecycle.ts:476-490`): it gets
  the supervisor mandate `at: "root"`, so the `supervisor-prompt` section and
  every root grant.
- Tree watch: `watchOnConversationCreatedJob`
  (`tasks/orchestration/watch/machine/internal/jobs.ts:268`) → `takeOverTreeWatch`
  retargets the watch and its undelivered inbox to the new conversation.
- Decisions are keyed by task; answers go to `latestAgentConversation(taskId)`.
  Nothing to move. `message_agent` and workers' reports resolve by task too.
- `requestCleanExit(..., { handedOver: true })` already makes the decisions
  exit precondition stand aside.

The one thing in the way: the exit finalize job
(`push-and-exit/server/internal/exit-clean-finalize-job.ts`) runs
`settleTaskOnExit`, which reads the root `done` (nothing to land) or
`attempted`. A `done` root stays `done` under any later attempt and emits
`taskStatusChanged{done}` (unblocking dependents). A hand-off in place must
close the conversation **without settling the task**.

## Design

One `handoff` tool, owned by push-and-exit (beside `exit_clean`, whose path it
takes — orchestration names no workflow, so it cannot live there), gated on a new root grant every
supervisor has. What "the next session" is gets decided by a successor
contribution; the default (no contributor claims the conversation) continues
in place. Role sessions contribute their existing new-session path.

### 1. `push-and-exit/plugins/handoff` (new plugin)

- Capability `sessionHandoff` (`session.handoff`) in push-and-exit's
  existing `capabilities` leaf.
- `server/`:
  - `Handoff.Successor` contribution (`defineServerContribution`):
    `{ id, claim(conversationId) → Promise<Successor | null> }` where
    `Successor = { record(input, tx?) ; exit: "new-session" }`. At most one may
    claim a conversation — two claims throw (loud). The tool never names a
    contributor (collection–consumer separation).
  - The `handoff` MCP tool, moved from `supervisor-roles/sessions/handoff`
    (same input: `handoff`, `move_open_tasks?`, `model?`), `when:
    granted(sessionHandoff)`.
    - A claimed successor → today's path: `requestCleanExit(conv, {
      handedOver: true, beforeClose: () => successor.record(input) })`.
    - None → **in place**: `requestCleanExit(conv, { handedOver: true,
      continueInPlace: { prompt, model } })`. `move_open_tasks: true` is
      refused here ("your tasks are already in this task's tree").
    - The prompt mirrors the role brief: the task's description, then
      `## Handoff from the previous conversation` (old conversation id + note).
  - Description rewritten to cover both and to say when to use it over
    `compact_context` (fresh context and recomputed system prompt vs a
    summary in the same session).
- `mandate-presets`' `supervisorPolicy` grants `sessionHandoff` on `root`
  (so roles inherit it; it must not also appear in the role's `extra.root`).
  Workers and side chats (which state `interactive`) never get it.

### 2. `push-and-exit`: close without settling, then relaunch

- `requestCleanExit` opts gain `continueInPlace?: { prompt: string; model?:
  ModelChoice }` (only with `handedOver`); passed through the finalize job's
  input (persisted, so it survives a restart).
- Finalize job, in-place branch: after the turn, **skip `settleTaskOnExit`**,
  `markConversationClosed` + `deleteConversation`, then
  `createConversation({ attemptId, prompt, model, launchedFrom })` — after the
  close, so the new one is the runner, not a side chat. Notification: "Handed
  off to a new conversation" (linking the new one).
- The root never passes through `done`; it may read `attempted` for the
  moment between close and launch (no dependents unblock on that).

### 3. `supervisor-roles/sessions/handoff`: becomes a successor

- Delete its tool; contribute `Handoff.Successor({ id: "supervisor-role",
  claim })`: claims when `roleOfConversation(conv)` is a role and the
  conversation is the session root; `record` = today's `recordHandoff`.
  Table, `handoff-launch` job, carries (decisions) unchanged.
- The `supervisorRole` gate is gone from handoff; root-only is now the grant's
  scope.

## Files

- New: `plugins/conversations/plugins/conversation-view/plugins/push-and-exit/plugins/handoff/`;
  capability in `push-and-exit/plugins/capabilities/core`.
- `plugins/tasks/plugins/mandate-presets/shared/policies.ts` — grant.
- `plugins/conversations/plugins/conversation-view/plugins/push-and-exit/server/internal/{clean-exit,exit-clean-finalize-job}.ts`.
- `plugins/tasks/plugins/supervisor-roles/plugins/sessions/plugins/handoff/server/{index.ts,internal/tool.ts → successor.ts}` + its `CLAUDE.md`.
- `plugins/tasks/plugins/supervisor-roles/plugins/sessions/CLAUDE.md` (`## Handoff`).

## Verification

- Unit: the grant resolves on a `supervisor` root and a `supervisor-role`
  root, not on a worker or an interactive task.
- DB-backed: finalize in-place branch — the task is not settled (no `done`,
  no completed attempt), the old conversation is closed, a new runner
  conversation exists on the same attempt with the note as its prompt.
  Successor registry: none claims → in place; a role session root → claimed;
  two claims → throws.
- Existing `handoff-take.test.ts` still passes.
- On the worktree build: launch a task with the Supervisor option, file a
  worker, ask the root to hand off. Check (query_db) the new conversation on
  the same attempt, the `task_watches` row now on it, the task still
  `in_progress`, and the worker's report reaching the new conversation. Then
  the same on a role session: a new session task launches as before.
