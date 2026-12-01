// What makes the tests metrics stale, in this process: a committed write of
// the tables they read (`test_runs`, `test_health_samples`). Fired by each
// writer AFTER its transaction commits — the ingest pass, the checkout-digests
// job, the cap job — so a refetch reads what was written. The metrics
// source's `changes` listens while a tab holds one of its queries.

const listeners = new Set<() => void>();

/** Listen for committed changes to the tests metrics' tables; returns the unsubscribe. */
export function onTestMetricsChanged(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** The tests metrics' tables changed (call after the write committed). */
export function testMetricsChanged(): void {
  for (const l of [...listeners]) l();
}
