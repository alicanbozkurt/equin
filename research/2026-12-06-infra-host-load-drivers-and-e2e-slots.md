# What drives host load 25–74, and why e2e waits named nobody

Decision D33 = A (dec-1796062822-b9wbi2), task-1796064603-zzecix. Asked: measure
what drives the host to load 25–57 on 18 cores, then make host admission keep
the host responsive under CPU load; and make an e2e slot wait name its holder,
sized from the same CPU budget.

Measured only from main's existing records, no load generated:

- `health-owners.jsonl` (+ `.1`) — main's owner sampler, every 30 s: CPU cores
  and memory per owner bucket, top processes. 69,390 readings, 2026-11-06 →
  12-06.
- `health-host.jsonl` — load average, `cpuBusyPct`, compressor, free memory.
- the op log (`~/.equin/logs/op-log`) — every build / check / test / push / e2e
  / script op: requested, granted, completed. 57,504 ops.
- `duress-episodes.jsonl`.

## 1. Load average is not CPU demand on this host

CPU busy share by load band (all of 2026-11-06 → 12-06):

| load (1 min) | hours | busy % p10 / p50 / p90 / p99 | mean cores attributed |
| --- | --- | --- | --- |
| < 18 | 533 | 2 / 8 / 40 / 66 | 2.4 |
| 18–25 | 17 | 35 / 55 / 78 / 89 | 9.3 |
| 25–35 | 13 | 38 / 59 / 82 / 92 | 10.0 |
| 35–60 | 10 | 39 / 57 / 83 / 99 | 9.6 |
| ≥ 60 | 4 | 41 / 55 / 98 / 100 | 10.6 |

At load 35–60 the median host is 57 % busy: ~8 of 18 cores idle. macOS's load
counts runnable threads, throttled darwinbg ones included (the sentinel already
dropped the load ratio as a duress signal for this reason,
research/2026-10-28-global-duress-trip-on-real-trouble.md). CPU ≥ 90 % busy for a
30 s window: 196 of 69,390 windows (0.3 %, 1.6 h in a month), 61 of them on
Nov 12, 47 on Nov 30, 21 on Dec 1 (the 54-spinner incident the CPU-saturation
backstop now handles).

The four reported episodes, per owner bucket (mean cores):

| episode | load p50 / max | busy cores | agent ops | backends | agents | other | Chrome |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Nov 30 16:00–18:50 | 33 / 108 | 13.1 | 8.1 | 1.5 | 0.7 | 1.2 | 0.7 |
| Dec 1 23:00 – Dec 2 01:30 | 21 / 116 | 9.6 | 5.4 | 1.0 | 0.5 | 0.8 | 0.9 |
| Dec 4 18:40–19:10 (rebase wave) | 74 / 134 | 11.5 | 4.3 | 2.3 | 1.0 | 1.2 | 1.2 |
| Dec 4 20:50–21:20 (push wave) | 23 / 41 | 12.2 | 7.4 | 1.2 | 1.1 | 0.5 | 0.1 |

None was CPU-saturated: 5–8 cores stood idle on average throughout.

## 2. Admitted work was a handful of ops

Ops running (granted, not completed) at the reported instants, from the op log:

| instant | running | waiting |
| --- | --- | --- |
| Nov 30 17:00 | 3 build, 2 test, 2 e2e | 1 test, 3 push |
| Nov 30 18:10 | 1 build, 3 test, 2 e2e, 1 push | 3 test, 1 e2e, 1 push |
| Dec 1 23:29 | 7 build, 2 test | 1 check, 3 test, 3 push |
| Dec 2 01:25 | 3 test | 2 push |
| Dec 4 18:52 | 1 build, 2 check, 2 test, 1 push, 1 e2e | 2 test, 1 push |
| Dec 4 21:10 | 3 build, 3 test, 1 push | 6 push, 1 test |

Tests and pushes already wait for the `cpu` grant (the memory window); pushes
run one at a time (the push mutex). What the load counts beyond them is the
unadmitted fleet: 120–210 agent processes, 30–80 backend processes and 650–870
"other" processes per reading in those windows.

## 3. Dec 4 was memory, not CPU

Compressor decompressions p50 19k/s and 27k/s (p90 47k and 60k), against 2–3k/s
on Nov 30 and Dec 2; 16 duress episodes 18:37–21:16, all
`decompressionsPerSec`. That is D28/D41's territory, landed in e8c7de59bd
(paging hosts count only free pages as room). The unadmitted holders that
wave added — 26 agent-run `git rebase` (3.6 GB) and 25 `equin push`
processes queued on the push mutex (3.6 GB) — are already charged against the
window as ops (pushes) or as the rest of the machine (rebases).

## Design questions, settled

- **Should test batches, e2e browsers and pushes wait for CPU headroom?** No
  CPU gate. In every reported episode the CPU had 5–8 idle cores; a gate on
  busy % would have fired 0.3 % of the month, and one on load average would
  gate on the throttled-thread count the sentinel already stopped trusting.
  Tests and pushes are already admitted by the memory window, which was the
  binding resource on Dec 4.
- **Should a wave of resuming agents be staggered?** Not on this evidence: the
  push wave was already serialized by the mutex (one push ran), and the
  rebase wave's cost was memory during a paging episode, which admission now
  reads (D41). Gating agent-run git would mean intercepting shell commands for
  a cost the window already sees.
- **Interactive work stays responsive** through the existing pieces: grant
  holders lifted to the foreground, everything else darwinbg, the
  CPU-saturation backstop demoting normal-priority agent work at ≥ 80 % of the
  cores.

## 4. e2e slots: who held them

E2e ops 2026-11-22 → 12-06 (2,719 runs): wait p50 0.1 s, p90 3 s, p99 157 s,
max 603 s; 71 over 60 s. Hold p50 37 s, p90 89 s, p99 727 s, max 7,199 s.
29 holds over 10 minutes took 10.2 of 48.9 slot-hours: film renders ("Create a
draft showcase video", "film video for reddit") and a before/after screen
sweep, up to 2 h each. Of the 121 waits over 30 s, 67 (8,164 of 12,616 wait
seconds, 65 %) queued while one of those long runs held a slot; 51 behind
runs under 10 min; 3 with no e2e op holding (agent-browser drive calls, which
the op log does not record).

The waits said only "waited N s for a browser slot". Now every holder
publishes a marker naming itself (`withE2eGrant`'s `holder`), and every waiter
is told the holders, longest first.

**Size.** A headless Chromium among the host's top processes (4,330 readings):
p50 0.2 cores, p90 5.7, max 13.4. One slot per 6 cores, at least 2 → 3 on this
host. Replaying the 14 days of requests and holds through a k-slot queue:

| slots | waits > 30 s | waits > 60 s | p99 wait | total wait |
| --- | --- | --- | --- | --- |
| 1 | 1,043 | 940 | 5,911 s | 20,737 min |
| 2 | 100 | 55 | 115 s | 172 min |
| 3 | 5 | 2 | 3 s | 8 min |
| 4 | 0 | 0 | 0 s | 1 min |

(2 slots reproduces the observed p99, 115 vs 157 s; the replay leaves out
drive calls.) A third browser costs ~0.2 cores typically and up to ~6 at its
heavy end, against 5–8 idle cores in the heaviest windows measured; its memory
is charged against the `cpu` window like any op's.

## Not done

- Agent-browser drive waits are still not recorded anywhere (no op record per
  call by design); their count is the host status's `drives.waiting`.
- Film renders keep a slot for hours; a fourth concurrent long run would again
  leave one slot. If that shows up, the cause to look at is the render itself.
