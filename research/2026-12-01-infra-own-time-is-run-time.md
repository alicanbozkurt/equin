# Slow-op "own time": measure what ran, not wall minus what was named

Task: task filed by the Performance and responsiveness supervisor (not the user), 2026-12-01.

## Context

`runtime-profiler` judges every op on `selfTotalMs` = wall − (named waits ∪ child ops ∪ claims).
Any await nobody named reads as the op's own work. Incidents cited:

| Incident | "own" | What it was | Class |
|---|---|---|---|
| `bg mail-cache:prefetch` (01:46 UTC Dec 1, task-1796091509-084ikd) | 183.7 s of 203.7 s | parked on a hand-rolled waiter list (`screenFirst`) while `enrich` waited on gmail quota | **unrecorded in-process await** |
| `bg watch-delivery:kqueue` (128bc974da) | ~100 s | the probe read the symlink's ctime, not its target's; that's a measurement bug, not an await | other |
| `loader prototypes.list` at boot (task-1795654220-sz7yap, parked) | 2–4.4 s | continuations queued behind other ops' turns on a busy loop | **event-loop queueing** |

So only one of the three incidents is the unrecorded-await class, and one is loop queueing.

## The suggested design cannot be built on this runtime (checked)

The task's example was to sum the op's synchronous slices through its async context. That needs a signal on
every context switch (turn start/end, tagged with the context running).

- Bun 1.4.5: `async_hooks.createHook({ before })` still never fires, and `executionAsyncId()` is 0
  (checked again today with `$EQUIN_SCRATCH/ah.ts`). The recorder's CLAUDE.md says the same for 1.4.4.
- `performance.eventLoopUtilization()` exists but returns zeros.
- Native `await` resumes through JSC promise jobs: nothing in userland can intercept them. AsyncLocalStorage
  restores its context without calling anything we own.
- The JSC sampling profiler (`infra/stack-sampler`, armed on main by health-monitor) gives the physical
  stack only. A resumed async function has no caller frame, so a sample can't be tied to an op.

**So per-op run time can't be measured exactly.** Any design approximates it. The approximations trade
off two things the recorder cares about:

- (i) clearing false "own" reports;
- (ii) the recorder's rule, kept everywhere so far, that it is *"conservative in the under direction"*:
  unknown time is over-reported as own, never hidden.

## Options

### A. Silence detection: no observable progress means the op wasn't running

Every recorder touchpoint in an op's context marks it as running:

- entry open and close, child open and close;
- `beginWait` and its end, leaf spans (db), deferred fs waits;
- `yieldMacrotask` / turn-queue turns (to be wired).

A stretch with no such mark, no open child and no open wait is a **silence gap**. If it overlaps no
registered loop stall and is longer than the margin the loop probe can miss (2 × (period + tolerance)
= 400 ms on main), the op could not have run there, apart from the unregistered head and tail slices that
the margin keeps. The gap becomes an `unattributed` wait:

- it shows as a layer on the row, positioned;
- it is not own time, and not filed as a gate wait;
- it is off until the probe has ticked, so tests and the web build behave as today.

- Clears the mail-prefetch class outright (183 s → ~0 own). Partly clears loop queueing, where the gaps
  between file calls are longer than 400 ms.
- **Hole (breaks rule ii):** a loop that does CPU work in many short slices between unmetered awaits, with
  no recorder call inside, hides that work. Examples: `for await` over a stream, hand-written
  `setImmediate` yields (14 server sites). Wiring `yieldMacrotask` covers the chunked loops that use it
  (34 files); streams stay a hole.
- Cost: one field write per touchpoint (the context is already looked up), plus an interval check when a
  gap closes.

### B. Thread-CPU upper bound: sound, cheap, but does not clear the incident

Judged own = min(self, thread CPU during the span + registered stall overlap + its own unfiled `io`
waits). The remainder is *provably* unattributed wait.

- Read `packages/thread-cpu-clock` at entry open and close, injected the same way as `installClock`.
- Keeps rule ii: an op can never have run longer than the thread did.
- Mail prefetch: main's backends were using 1–4 cores between 01:43 and 01:47 (health-owners log). The main
  JS thread's own share isn't logged, so the bound would likely be ~30–70% of the window. The report would
  **still fire**, but would read "≤ N s could be its own; ≥ M s unattributed wait", which points straight
  at the missing wait name.
- It also doesn't help loop queueing, because the thread is busy during it.

### C. Judge cost (op-time) on sampled CPU per code location; keep wall-based slow-op as latency

On main the JSC sampler already samples the thread at about 230 Hz. Samples are mapped to plugin and file,
and op-time judges *cost* from them: exact and sound, with no async attribution problem. Per-op slow-op
stays wall-based latency, which D26 already demotes to evidence on end-to-end reports.

- The largest change: op-time's unit moves from op to code location, and it works on main only.
  Worktrees keep today's behaviour.

## Decision (supervisor, 2026-12-01): B

Build B. Never hiding work matters more than silencing the mail-prefetch class. What made these
reports expensive was that they *read as CPU work*: a report reading "≤N s own, ≥M s unattributed
wait" tells the triager at a glance that the op was waiting, which is enough. A and C are not built.

**C stays the future exact option.** Per-code CPU cost from the JSC stack sampler is the only measure
of "what actually ran" that needs no per-context signal. op-time would judge sampled CPU per plugin
and file (main only, where health-monitor already drains the sampler). Per-op wall-based slow-op would
remain the latency signal that D26 turns into end-to-end evidence. Revisit if false-own reports keep
costing investigations after B, or once Bun ships a turn signal (`async_hooks` `before`), which would
make the exact per-op sum (the task's original idea) possible.

## Recommendation (before the decision)

**B now**, and **A only with explicit approval** to relax rule ii for the stream-loop hole:

- B is sound and small, and turns every future "false own" report into a self-explaining one.
- A is the only option that silences the mail-prefetch class, at the price of a known blind spot.

C is the principled end state for cost, but it's a redesign of op-time, not this task's size.

## Verification (whichever option)

- Recorder unit tests:
  - an op parked on a hand-rolled promise (A: `unattributed` ≈ gap − margin; B: own ≤ CPU);
  - a CPU-bound op (own unchanged);
  - a sync block (own kept through the stall overlap).
- Bench the hot-path cost with `scripts/fs-meter-bench.ts`.
- Before/after: no history holds per-op CPU or silence, so it can't be replayed. Add
  `unattributedTotalMs` to aggregates. After main rebuilds, compare `get_runtime_profile` judged own vs
  wall-minus-named over an hour, and count op-time / slow-op reports filed in the 24 h before vs after.
