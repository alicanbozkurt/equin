import { hash53 } from "@plugins/packages/plugins/string-hash/core";
import { SAMPLE_PER_BUNDLE, type SampleStratum } from "./review";

// Which pool messages the sample holds (design §5): every one that needs
// the user, every one with a fact, and up to SAMPLE_PER_BUNDLE more per
// bundle — chosen by a hash of the message id, so the pick is spread over
// the pool rather than its newest, and the same pool always gives the same
// sample.

/** A sorted pool message, as the pick reads it. */
export type PoolSort = {
  messageId: string;
  bundle: string;
  needs: boolean;
  hasFact: boolean;
};

export function pickSample(
  pool: readonly PoolSort[],
): { messageId: string; stratum: SampleStratum }[] {
  const out: { messageId: string; stratum: SampleStratum }[] = [];
  const rest = new Map<string, PoolSort[]>();
  for (const p of pool) {
    if (p.needs) out.push({ messageId: p.messageId, stratum: "needs" });
    else if (p.hasFact) out.push({ messageId: p.messageId, stratum: "fact" });
    else {
      const list = rest.get(p.bundle) ?? [];
      list.push(p);
      rest.set(p.bundle, list);
    }
  }
  for (const list of rest.values()) {
    const ranked = list
      .map((p) => ({ p, h: hash53(p.messageId) }))
      .sort((a, b) => a.h - b.h || a.p.messageId.localeCompare(b.p.messageId));
    for (const { p } of ranked.slice(0, SAMPLE_PER_BUNDLE))
      out.push({ messageId: p.messageId, stratum: "bundle" });
  }
  return out;
}
