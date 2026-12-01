# Host admission: book one peak, not every holder's peak at once

Task: task-1796157502-ejkppq ("Investigate tasks stalled for hours in queue"), asked by the user.

## Context

On 2026-12-01, from about 18:00 local time, agent ops (build / test / check / push) waited for a host `cpu` slot for up to 2h50m. 25+ ops were waiting while the health monitor showed ~24 GB available. The window that decides how many slots the fleet may hold (`fleetWindow`, `host-admission/core/internal/fleet-memory.ts`) stayed at 3–4 of 9 slots, which left agents 2–3 slots.

What closed it was the charge, not the measured use. `fleetCharge` books every running holder at `max(reserveBytes, bytes)` and sums them. `reserveBytes` is the p95 of the holder's kind of work (`holderReserve`: build 7.9 GB, push 5.6 GB, test 2.9 GB). Two readings from that afternoon:

| reading | holders | measured | charged | allowed | window |
|---|---|---|---|---|---|
| 20:40 | push, build, test, test | 3.2 GB | 19.2 GB holders + 6.2 GB rest = 25.4 GB | 23.9 GB | 3 |
| 21:16 | build, build, build | 5.9 GB | 23.8 GB holders + 7.8 GB rest = 31.6 GB | 26.6 GB | 1 |

So 16–18 GB was held back for growth that only comes if every running holder reaches its p95 peak at the same moment. Peaks are short and rarely line up. Recorded peaks over the last 4000 holders: build p50 3.3 / p90 6.6 GB, push p50 2.2 / p90 5.0 GB, check p50 1.3 / p90 5.4 GB, test p50 0.7 / p90 2.4 GB.

Out of scope here: sidequest starvation and refreshing priority on a track change (Fix 2/3 from the investigation), and the 38–40 GB used outside the ops.

## Change

Book every holder's measured use, plus room for **one** holder to grow to its reservation: the largest remaining headroom.

```
holdersBytes = Σ h.bytes + max_h max(0, h.reserveBytes − h.bytes)
restBytes    = unchanged: max(unrecordedUnits × PER_UNIT_BYTES, opsBytes − Σ h.bytes)
bytes        = holdersBytes + restBytes
```

- **Still never below measured use.** Σ `h.bytes` + rest ≥ `opsBytes`, as before.
- **A holder past its reservation** contributes headroom 0, and its measured bytes are counted in full, as before.
- **The single largest headroom is kept,** so the heaviest holder still has room to reach its p95 even when everyone else's use is measured.
- **One full slot keeps its whole reservation.** A just-started build (measured ≈ 0) still books its whole 7.9 GB when it's the biggest growth outstanding.
- **What the next acquirer is charged is unchanged** (a quantum per new slot, `fleetWindow`'s `floor(left / PER_UNIT_BYTES)`). It becomes a holder with its own reservation at the next 30 s reading.

Result on the two readings above:
- 20:40: 3.2 + 6.6 + 6.2 = 16.0 GB booked; 4 held + ⌊7.9 / 3.6⌋ = window 3 → 6, agents 2 → 4 slots (interactive floor `max(1, ⌊6/3⌋)` = 2).
- 21:16: 5.9 + 7.3 + 7.8 = 21.0 GB booked; 3 held + ⌊5.6 / 3.6⌋ = window 1 → 4.

Why one headroom and not two: with two, the 20:40 reading reaches only a window of 4 (3.2 + 6.6 + 5.4 + 6.2 = 21.4 GB booked), a one-slot gain, which is not worth the change. Overlap of peaks can't be measured from today's data: the holder-peak ledger keeps each holder's peak, not when it happened. So this rests on the backstops below rather than on a measured overlap rate.

### Safety: what catches holders that do peak together

1. **The window is re-measured every 30 s** (main's owner sampler). Growing holders raise `bytes`, and the window closes to new acquires at once.
2. **The duress gate** (`framework/cli/op-runtime` `admission-valve.ts`): when the sentinel's compressor-decompression signal trips the latch, agent builds run one at a time and an admitted build re-checks and requeues.
3. **Worst case is bounded.** Overcommit is at most the sum of every headroom but the largest. That is ~7–14 GB with 2–3 builds, against the 2026-11-12 incident's ~30 GB, which had no reservation at all.

The comment block at the top of `fleet-memory.ts` and the host-admission `CLAUDE.md` section ("Holders are charged per holder…") say "each share: reserved, or measured if larger". Both get rewritten to say what is booked and why one peak.

## Files

- `plugins/infra/plugins/host/plugins/host-admission/core/internal/fleet-memory.ts`
  - `fleetCharge`: the formula above.
  - `FleetCharge.headroomBytes` replaced by `peakRoomBytes` / `peakRoomWork` (also on `FleetWindow`), so the words can name it.
  - Built differently from this plan: a holder whose reservation is `unmeasured` (no record, a quantum per unit) keeps its whole reservation — it is a guess, not a measured peak, so nothing says its peak is brief.
  - The file-top comment.
  - `describeHolders`: per group, show `used/peak` (rename `reserved` to the group's p95 reservation, which is no longer what's charged).
- `plugins/infra/plugins/host/plugins/host-admission/server/internal/grant.ts` `describeAdmission`: the reason reads `ops charged X GB (N slots held, Y GB measured + Z GB for one build to peak; holders used/peak: …)`, so a waiter sees the booking that closed the window.
- `plugins/infra/plugins/host/plugins/host-admission/core/internal/fleet-memory.test.ts`: update the "measured reservation" case (7 GB → 2.0 + 3.5 = 5.5 GB), and add:
  - two builds far below their reservation book one headroom;
  - a holder past its reservation adds no headroom;
  - the 2026-12-01 20:40 reading gives a window of 6 on a 64 GB box (was 3);
  - the charge is still ≥ `opsBytes`.
- `plugins/infra/plugins/host/plugins/host-admission/CLAUDE.md`: the "measured window" formula and the holders paragraph.
- `plugins/debug/plugins/sentinel/plugins/machine-usage/machine/internal/owner-sampler.ts:99`: comment wording only.

## Verification

- `./equin test plugins/infra/plugins/host/plugins/host-admission`.
- Type-check via `./equin build`.
- After the build, recompute `fleetWindow` on the live `~/.equin/locks/fleet-memory/fleet-memory.json` with the new code (a `./equin run` scratch script) and compare it with what the waiters' reasons show. Only main's CLI acquires against the live pool after it lands, so the real effect shows after push: the waiters' `memory window N of 9` should rise and `get_queue_health` / `op_log_ops` waits should drop.
- Watch the next day's duress episodes (`readDuressEpisodes`) for a rise in memory-trip episodes. This is the signal that one headroom is too few.
