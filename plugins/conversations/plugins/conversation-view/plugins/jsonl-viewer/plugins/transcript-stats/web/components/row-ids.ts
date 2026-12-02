import type { JsonlEvent } from "@plugins/conversations/plugins/transcript-source/core";
import { eventKey } from "@plugins/conversations/plugins/conversation-view/plugins/jsonl-viewer/core";

/** Separates a row id's occurrence number from its event key (never in a key). */
const OCCURRENCE = "\u001f";

/**
 * Each drawn row's id, by content identity: the row's event key, prefixed with
 * how many earlier rows carry the same key. A key can name two rows — a
 * background tool call and its task-notification share `tool:<id>` — and the
 * n-th row carrying it in document order is the n-th in `visible` order.
 * Identity, never position: older pages land ABOVE the rows drawn, and a
 * position would name a different row after every landing.
 */
export function rowIds(visible: readonly JsonlEvent[]): string[] {
  const seen = new Map<string, number>();
  return visible.map((event) => {
    const key = eventKey(event);
    const n = seen.get(key) ?? 0;
    seen.set(key, n + 1);
    return `${n}${OCCURRENCE}${key}`;
  });
}

/** The row a {@link rowIds} id names under `root`, or null when it is not drawn. */
export function resolveRowId(root: ParentNode, id: string): Element | null {
  const at = id.indexOf(OCCURRENCE);
  const n = Number(id.slice(0, at));
  const selector = `[data-event-key="${CSS.escape(id.slice(at + 1))}"]`;
  return n === 0
    ? root.querySelector(selector)
    : (root.querySelectorAll(selector)[n] ?? null);
}
