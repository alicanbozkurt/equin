# Where an agent's "before" capture comes from

Status: design, waiting on a decision (task for conv-1796474278-omcoli,
filed by the Harness supervisor from the Performance investigation of
report-1796474100-1xyykn).

## What happened

12:30–12:35 UTC Dec 5: ~105 page boots on main in 5 minutes, all automated
(latency ledger: 47 finished automated page loads, 0 real). Four agent
conversations captured "before" screenshots of main for surface-parts rollout
batches at the same time (`surface-shots.ts --url http://equin.localhost:8700`,
`sidebar-rail-verify.ts --url …`, agent-browser navigations). The op-rate
monitor flagged every boot loader (config-v2.scopes 106 calls, usual ≤ 20) with
no word on who called them; attributing it took a transcript search.

## Why agents point at main

It is the documented spelling. The usage block of
`surface-parts/e2e/surface-shots.ts`, `places-map/e2e/surface-shots.ts`,
`places-map/e2e/sheet-shots.ts`, `website/e2e/app-screenshots.ts` and the
website apps `CLAUDE.md` all say `--url http://equin.localhost:<port>` for the
"before" half. A before/after needs *main's code*, and main's deploy is the only
build of main's code on the machine. Nothing else answers "how does this look
without my change".

## Measured cost of the current way

- Per boot on main: ~1.2 s of `sub` wall summed over its ~40 boot
  subscriptions, almost all of it waiting (git spawns, read admission); own
  time ≈ 0 (runtime profile of main, 14 min window, 81 boots).
- Volume, last 7 days (main's latency ledger, finished page loads):
  automated 16–502 a day, real 49–1,422 a day. Busiest 5-min bucket:
  automated 47, real 51. Automated load on main is of the same order as the
  user's own peaks, not above it.
- User-visible slowdown during the 12:30 burst: none measured.
- The real cost so far is attention: the op-rate alarms it raises carry no
  origin, so each burst reads as a regression until someone searches
  transcripts.

## Options for "main's look" without the user's live main

| | What | Cost | Needs |
|---|---|---|---|
| A | Keep main as the before target, but as a named, sanctioned target: `--main` (resolved from the deploy registry, no port typed), `--url` at main's namespace refused with a pointer to it. Writes are already 403 there. | 0 builds. ~1 s of mostly-waiting server wall per boot on main, as today. | Nothing new. Still drives the user's server. |
| B | A shared read-only **base deploy** per main commit (e.g. namespace `base`): built lazily on the first `--base` run after main moves, reused by every agent until main moves again, its own backend and DB fork, reaped on the next main commit. | One extra full build (~10 min of host CPU) per main commit that someone asks a before of — on a rollout day close to one per push, 20–40 builds a day — plus one resident backend (~1 GB) and one DB fork. | A new long-lived service; a build trigger off main's advance; a reaper. |
| C | The agent's own build at its merge base: temp-commit the change away, build, capture, put it back, build again. | +2 full builds (~20 min host CPU) per comparison per agent. Four agents ≈ 80 min of build CPU to save ~2 min of mostly-waiting server wall on main. | Nothing new; the agent's own time. |
| D | Merge-base checkout as a composition build (`gate-base-*` style throwaway checkout, built and served) | Same as C per agent, plus checkout + install (~1.5 min). | Serving a scratch checkout. |

C and D cost two orders of magnitude more host CPU than the boots they remove,
so they are out. B is the only option that keeps agents off the user's server;
it is a new long-lived service and costs builds, so it is the user's call. A is
the minimum and is what the harness supports today, minus the hand-typed URL.

## Recommendation

**A now, B only if the burst ever shows up as a user-visible slowdown.** The
measured harm is alarm noise, not load. That is fixed by attribution,
which needs no decision and lands with this note: the runtime profiler counts
each op's calls per client (`Aggregate.byClient`: `agent:<source>` or `user`,
plus an exact `noClientCount`), and an op-rate report carries the window's
split (the five busiest clients, `other`, `unknown`). The live socket is
dialed from a SharedWorker, which carries none of the browser context's agent
headers, so an automated page now dials it with its agent mark as a query
parameter; without that every subscription of an e2e boot read as `user`.
Checked on a worktree build: an e2e boot's subs and loaders count as
`agent:e2e:screenshot`. With A, the refusal is honest: `--url` at
main is refused, `--main` is the one spelling, and it prints that it drives the
user's live app read-only.

A guard here would be the wrong rung on its own: a `--reason` flag on `--url`
would be filled in by every rollout agent and stop nothing. The only fix that
removes the load is B.

## Not decided here

- e2e sources do not carry the conversation id (`e2e:<script>`), while the agent
  browser's do (`mcp-browser:<conv>`). Adding it means the harness reads
  `EQUIN_CONVERSATION_ID`, which `e2e-harness:target-not-env-derived` bans for
  every `readEnv` in `e2e/` (it is about targets, but matches the whole family).
  Small, but it changes that check's scope.
