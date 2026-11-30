# One `handoff` path: always a new task

## Context

`handoff` (10bbb1483b) has two paths:

- **Supervisor role session** → a NEW root task (`openRoleSession`), its tree
  empty (open tasks move only with `move_open_tasks`), open decisions moved
  over (`SessionHandoff.Carry` "decisions"), note in
  `supervisor_session_handoffs`, launched by `supervisor-roles.handoff-launch`
  once the old root settles.
- **Any other supervisor** → a fresh conversation on the SAME task
  (`continueInPlace` in push-and-exit's finalize job).

The user: a handoff is for starting from fresh context, so it should always
create a new task — empty tree, decisions inherited — like the role path, and
through one path. The in-place branch goes away.

## Design

The role path already has the right shape; lift it out of `supervisor-roles`
into the `handoff` plugin
(`conversations/conversation-view/push-and-exit/plugins/handoff`), and make the
role contribute only what is role-specific: how its next task is built.

### 1. Generic hand-off record (moves from sessions)

- Table `task_handoffs` (renamed from `supervisor_session_handoffs`, data
  migrated by the generated migration + a copy): `fromTaskId` PK, `handoff`,
  `moveOpenTasks`, `model`, `createdAt`, `consumedAt`, `toTaskId`. Drop
  `roleId` (a role finds its pending note through its own session roots,
  below).
- `recordHandoff`, `pendingHandoffOf(fromTaskId)`, `consumeHandoff`,
  `handoffBrief` move from `sessions/server/internal/handoff{,-take}.ts`
  into the handoff plugin unchanged in behaviour.
- `SessionHandoff.Carry` → `Handoff.Carry` (same signature). The decisions
  carry moves with it (from `sessions/plugins/handoff/carry-decisions.ts`);
  it stays the only carry for now.

### 2. The tool

`handoff` always records, then closes through `exit_clean`'s path:
`requestCleanExit(conv, { handedOver: true, beforeClose: () =>
recordHandoff(...) })`. The old root settles as any exit does (as role
sessions already do). `move_open_tasks` applies to every caller (default
false — empty tree). Description rewritten: one behaviour, no "otherwise".

### 3. Launch: one job, a successor builds the task

- `handoff.launch` job on `taskStatusChanged` (replaces
  `supervisor-roles.handoff-launch`): a pending note on a root that settled →
  `successorOf(fromTaskId).open(fromTaskId, model)`.
- `Handoff.Successor({ id, claim(fromTaskId) → { open } | null })` — at most
  one claims (kept). Role contributes `open = openRoleSession(role, model)`,
  which already takes the pending note on its transaction (it now looks the
  note up by the role's latest ended session root instead of `roleId`).
- **Default successor** (nobody claims): `openContinuation(fromTaskId,
  model)`, one transaction:
  - `createTask`: same title, same folder (a sibling; a root stays a root),
    the old root's stated mandate, filed from the handoff plugin;
  - description = the **original** brief (walk `task_handoffs` back from
    `fromTaskId` via `toTaskId` to the first task of the chain — no string
    parsing, no growing chain of notes) + `handoffBrief(taken, carried)`;
  - `consumeHandoff` (moves children if asked, runs carries, stamps);
  - after commit, `armTaskAutoStart({ taskId, model })` (`@plugins/tasks/server`).
- Per-task launch options carry through a new `carry` verb on the
  launch-option registry (`carryLaunchOptions`, beside `inherit`): preprompt
  (whole, whatever its inherit toggle), thinking mode, workspace. Auto-start
  and the Supervisor option do not carry (the successor arms itself and
  states the mandate). Track is not copied.
- The row keeps `from_conversation_id`: the continuation's author.
- An owned mandate (a role's) with no claiming successor is refused by the
  tool before it closes.

### 4. Delete

- push-and-exit: `continueInPlace` (`clean-exit.ts`,
  `exit-clean-finalize-job.ts` `handOverInPlace`, `ContinueInPlaceSchema`).
- handoff plugin: `brief.ts` (`inPlaceBrief`) and its test.
- sessions: `handoff.ts`, `handoff-take.ts`, `carry.ts`, `tables.ts`, the
  `handoffLaunchJob` registration; `sessions/plugins/handoff` shrinks to the
  role's `Handoff.Successor` (or folds into sessions).
- CLAUDE.md `## Handoff` sections of both plugins rewritten; the 2026-11-30
  handoff doc gets a pointer to this one.

## Not covered

- Tasks waiting on the old root (`task_dependencies`) unblock when it settles
  `done`, as role sessions already do today; they are not re-pointed to the
  successor. Supervisor roots rarely have dependents — flag if that matters.

## Files

- `plugins/conversations/plugins/conversation-view/plugins/push-and-exit/plugins/handoff/server/**` (table, take, carry, job, default successor, tool)
- `plugins/conversations/plugins/conversation-view/plugins/push-and-exit/server/internal/{clean-exit,exit-clean-finalize-job}.ts`
- `plugins/tasks/plugins/supervisor-roles/plugins/sessions/server/{index.ts,internal/launch.ts}` + `plugins/handoff/`
- Carries in `tasks/plugins/{task-preprompt,task-effort,task-track}/server`

## Verification

- Unit: `handoff-take.test.ts` moved and run against the new table; chain
  walk (A→B→C brief is A's description + C's note); successor registry
  (none → default, role → role, two → throws).
- DB-backed: default successor creates a sibling task with the mandate,
  decisions moved, children stay unless asked, note consumed.
- Worktree build: a Supervisor-option task with a worker and an open
  decision calls `handoff` → old root settles, a new task appears beside it
  and launches, `list_decisions` there shows the decision, its tree is empty.
  Same on a role session: the role's next session as before.
