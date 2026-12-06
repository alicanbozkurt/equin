/**
 * Which messages of a thread are open, as the reader draws them: what the
 * thread held when it opened sets the defaults — the last message and the
 * unread ones open, the rest folded — a message that arrives while it is open
 * (a reply just sent, one received) opens, and the last is always open (it
 * has no fold to click). A click is remembered over the defaults.
 */
export type ThreadFolds = {
  /** Every message the thread held when it opened. */
  seen: ReadonlySet<string>;
  /** Those open when it opened. */
  open: ReadonlySet<string>;
  /** Each message a click opened (true) or folded (false). */
  clicked: ReadonlyMap<string, boolean>;
};

type FoldMessage = { id: string; unread: boolean };

/** The folds of a thread as it opens. */
export function initialFolds(messages: readonly FoldMessage[]): ThreadFolds {
  const last = messages.at(-1)?.id;
  return {
    seen: new Set(messages.map((m) => m.id)),
    open: new Set(
      messages.filter((m) => m.unread || m.id === last).map((m) => m.id),
    ),
    clicked: new Map(),
  };
}

/** Whether a message is open, `last` the id of the thread's last message now. */
export function isMessageOpen(
  folds: ThreadFolds,
  id: string,
  last: string | undefined,
): boolean {
  if (id === last) return true;
  return folds.clicked.get(id) ?? (!folds.seen.has(id) || folds.open.has(id));
}

/** The folds after a click on a message's header. */
export function toggleFold(
  folds: ThreadFolds,
  id: string,
  last: string | undefined,
): ThreadFolds {
  return {
    ...folds,
    clicked: new Map(folds.clicked).set(id, !isMessageOpen(folds, id, last)),
  };
}
