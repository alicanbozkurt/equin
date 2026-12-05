// What an op's own time was made of (see "Own time split" in recorder.ts's
// module header). The run-time cap bounds own time by two halves the turn
// ledger already measures — the thread time credited to the op and the work
// it awaited off the thread while the thread was idle — and judging only
// their sum read host overload as an op's own work: on 2026-12-04 18:52 UTC
// (load 91–130 on 18 cores) `bg conversations:status-reconcile` filed
// 27,072 ms "own" while the whole backend ran ~16 s of CPU on every thread.
// The split names each part, so a report says which one was large.

/**
 * An op's own time by what it was. Parts are in ms and sum to the own time
 * they were fitted to (`fitOwnSplit`); `sharedMs` is a mark inside the
 * on-thread parts, not an addend.
 */
export interface OwnSplit {
  /**
   * The thread's CPU in the stretches credited to the op (`CLOCK_THREAD_CPUTIME`
   * deltas between touchpoints): code that ran on the JS thread.
   */
  cpuMs: number;
  /**
   * Registered event-loop stalls in those stretches while the thread was NOT
   * on CPU: descheduled on a loaded host, or blocked in a syscall (a sync
   * read, a `spawnSync`). The thread could run nothing else, but it was not
   * computing; on a host at load ≫ cores it is mostly the scheduler's.
   */
  stalledMs: number;
  /**
   * Of `cpuMs + stalledMs`, the part of stretches credited to this op AND to
   * another one: a stretch between two touchpoints of different ops is given
   * in full to both ends, as the runtime cannot say where one's turn ended
   * and the other's began (see "The turn ledger"). Own time is an upper bound
   * by this much; summed over ops, it is counted twice.
   */
  sharedMs: number;
  /**
   * Work awaited off the thread while the thread was idle, by what: `db` (the
   * op's queries, issue → answer read), `io` (file calls, child processes,
   * workers), or another plain leaf kind. Off-thread time the thread spent
   * running anything is never in it.
   */
  awaitedMs: Readonly<Record<string, number>>;
}

/** The sum of the parts (`sharedMs` excluded: it is inside them). */
export function ownSplitTotal(s: OwnSplit): number {
  let total = s.cpuMs + s.stalledMs;
  for (const k in s.awaitedMs) total += s.awaitedMs[k]!;
  return total;
}

/**
 * Fit a split's parts to an own time no larger than their sum: the parts are
 * upper bounds (the cap is their sum, and own time can be less — the op's
 * wall less its waits and child ops was smaller, or attended time took machine
 * sleep off). Trimmed in the order of their uncertainty: awaited work first
 * (a SUM over calls, so concurrent queries overlap in it), proportionally
 * across its kinds, then stalled time, then CPU — the one exact reading.
 * `sharedMs` is clipped to what stays on the thread. A split already within
 * `ownMs` is returned as is.
 */
export function fitOwnSplit(s: OwnSplit, ownMs: number): OwnSplit {
  let excess = ownSplitTotal(s) - Math.max(0, ownMs);
  if (!(excess > 1e-9)) return s;
  let awaitedTotal = 0;
  for (const k in s.awaitedMs) awaitedTotal += s.awaitedMs[k]!;
  const awaitedCut = Math.min(excess, awaitedTotal);
  const keep =
    awaitedTotal > 0 ? (awaitedTotal - awaitedCut) / awaitedTotal : 0;
  const awaitedMs: Record<string, number> = {};
  for (const k in s.awaitedMs) {
    const v = s.awaitedMs[k]! * keep;
    if (v > 0) awaitedMs[k] = v;
  }
  excess -= awaitedCut;
  const stalledCut = Math.min(excess, s.stalledMs);
  excess -= stalledCut;
  const cpuMs = Math.max(0, s.cpuMs - excess);
  const stalledMs = s.stalledMs - stalledCut;
  return {
    cpuMs,
    stalledMs,
    sharedMs: Math.min(s.sharedMs, cpuMs + stalledMs),
    awaitedMs,
  };
}
