# Side chats: lifecycle, settlement on close, and the "Side chat of" field

## Context

A decision's side chat (`tasks/decisions/ask`) is an agent started through
`agent-thread`'s `useStartThread`: a task under "Decision questions", linked to
the decision by `tasks/task-subject`, running in a scratch workspace. Today:

- its × only hides the panel (a page-memory flag); the agent idles until it
  hibernates and its task stays `in_progress` forever;
- the thread cannot be folded;
- resolving the decision leaves the chat running;
- side chats fill the sidebar Queue like any agent;
- its task never settles: the user's rule — a side chat's task must end done
  or dropped once its conversation ends.

Outcome wanted: × ends the conversation and settles its task (the link
stays); resolving the decision ends its chat; the thread folds; side chats are
a filterable field, hidden from the Queue by a visible default filter.

## 1. Scope: side chats only

The other close paths (the Exit menu, Push & Exit, the sidebar ×) are out of
scope and unchanged: the rule "the task ends done or dropped" is asked for the
side chats' threads only.

## 2. Agent thread: × settles, header folds

`conversations/agent-thread`:

- `EndThreadButton` ends the thread through a new agent-thread machine
  endpoint `POST /api/conversations/:id/end-thread`: `settleTaskOnExit(conv,
  "exit-clean")` (drop-and-exit's existing policy, the one `exit_clean` uses: no
  work → deliver, i.e. `recordFinishedRun`, task `done`), then
  `markConversationClosed` + teardown — the drop-and-exit handler's shape with
  the other settlement. `nothing-to-land` is removed by the `tasks.finished-run`
  trigger on resume, so a reply reads `in_progress` again (a `scratch` delivery
  would survive a reopen: not used). Task done, link kept, resumable by the
  composer — instead of drop-and-close. Ask equin and Places use it too: their
  threads now end *done*, not dropped.
- `AgentThread` gets `fold?: { keep: string }`: the header's title + status
  become the trigger of `useCollapsible({ defaultOpen: true, keep })`
  (`primitives/collapsible`, as `TaskDecisionsPanel` does), body in `FoldMotion`,
  `headerAction` stays a separate button (no nested buttons). Folded = the
  one-line header with its live status.

`tasks/decisions/ask`:

- The thread's `headerAction` becomes `EndThreadButton`; the 💬 toggle keeps
  showing / hiding the area (its dot stays).
- `fold: { keep: \`decision-chat:${decision.id}\` }`.
- An ended thread stays drawn with its "Done" status; a reply resumes it.

## 3. Resolving a decision ends its chat

- `tasks/decisions` declares a `decision.closed` trigger event
  (`infra/events` `defineTriggerEvent`, payload `{ decisionId, taskId }`),
  emitted from both close paths — `updateDecision` (`server/internal/repo.ts`,
  `transition === "closed"`) and the answer path
  (`machine/internal/answers.ts`) — in the close's transaction. Decisions names
  no consumer.
- `decisions/ask` contributes a `Trigger({ on: decision.closed, do: job })`:
  `findSubjectTask({ kind: DECISION_ASK_SUBJECT_KIND, id })`
  (`task-subject/server`) → its open conversation(s) ended through the same
  end-thread settlement (task done). No chat → nothing.
- Reopening a decision does nothing; the chat resumes when the user replies.
- **Decision deleted** (only via its asking task's cascade): verify whether
  tasks-core emits a task-deleted event; if so ask drops its chat tasks on it;
  if not, this case is filed as a follow-up rather than built here.
  *Done in the follow-up (task-1796563536-hy5bxv):* no event exists, and no
  app path deletes a task at all, so the chat is tied to its decision in the
  database: a `decisions` AFTER DELETE trigger deletes the chat's tasks, and
  the sdk runtime lists an agent whose row is gone so the sweep stops it.

## 4. "Side chat of" field and the Queue's default filter

- New plugin `conversations/agent-thread/plugins/thread-host`: a **task**
  extension `tasks_ext_thread_host` (`defineExtensionShape` with
  `exposes: { parent: tasksEntityRef, name: "sideChatOf" }`, `defineExtension`,
  `LiveColumns.Expose` — the `task-track` pattern). Task-parent, because a
  task-parent exposure already reaches the Queue (`track` filters there) and a
  side chat is a property of the task.
- Value: the host's plugin id, nullable (empty = ordinary agent), labelled
  "Side chat of", shown as the host plugin's label.
- Written at launch: `useStartThread` passes it as a launch option alongside
  `workspace` / `autoStart` (the existing launch-option path in
  `primitives/launch` → `tasks/machine/internal/handle-launch-task.ts`). Not
  derived from `filedFrom` (ordinary filings set it too) nor from the scratch
  workspace (true today, not the meaning).
- Migration backfill: tasks whose attempt has `workspace.kind = 'scratch'` get
  `sideChatOf = filed_from` (the three hosts: decisions/ask, hints/ask,
  places-map).
- Queue: the `queue` view row in
  `config/conversations/conversations-view/data-view/conversations-sidebar.jsonc`
  gets `filter: sideChatOf is-empty` (not `locked`): a visible, removable chip.
  "Only side chats" = `is-not-empty`; "only decision chats" = `= tasks.decisions.ask`;
  groupable and savable as a preset like any field.

## Files (representative)

- `plugins/conversations/plugins/agent-thread/web/components/{end-thread-button,agent-thread,agent-thread-view}.tsx`, `web/internal/use-start-thread.ts`.
- `plugins/conversations/plugins/agent-thread/plugins/thread-host/` (new).
- `plugins/tasks/plugins/decisions/{core,server/internal/repo.ts,machine/internal/answers.ts}` — the event.
- `plugins/tasks/plugins/decisions/plugins/ask/{web/components/decision-ask.tsx,server}` — header action, fold, trigger.
- `config/conversations/conversations-view/data-view/conversations-sidebar.jsonc`.
- CLAUDE.md of agent-thread, decisions/ask.

## Verification

- Unit: ending a thread on a scratch attempt makes the task `done`, and a
  resume makes it `in_progress` again.
- `./equin build` (migration + backfill), `./equin check`, `./equin test` on the
  touched plugins.
- e2e on the build: open a decision chat, ask, × → conversation `done`, task
  `done`, thread still shown, reply resumes it; fold survives reload; close the
  decision via `update_decision` → its chat ends; Queue hides the side chat,
  removing the chip shows it, `is-not-empty` shows only side chats.
- `register_before_after` for the thread header (folded / ended) and the Queue
  chip.
