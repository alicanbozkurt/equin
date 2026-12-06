/**
 * The browser's asks for sender pictures, batched: every avatar that finds
 * no row asks for its address, and the addresses asked within one tick go
 * out as one request (≤ `max` each). An address is asked once per page
 * life — its row then answers, live.
 */
export interface WantQueue {
  want(address: string): void;
}

export function createWantQueue(opts: {
  send: (addresses: string[]) => void;
  max: number;
  schedule?: (flush: () => void) => void;
}): WantQueue {
  const schedule = opts.schedule ?? queueMicrotask;
  const asked = new Set<string>();
  let batch: string[] = [];
  const flush = () => {
    const all = batch;
    batch = [];
    for (let i = 0; i < all.length; i += opts.max)
      opts.send(all.slice(i, i + opts.max));
  };
  return {
    want(address) {
      if (asked.has(address)) return;
      asked.add(address);
      if (batch.length === 0) schedule(flush);
      batch.push(address);
    },
  };
}
