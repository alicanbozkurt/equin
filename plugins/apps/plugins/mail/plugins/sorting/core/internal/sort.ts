import type {
  Mailbox,
  MessageFacts,
  ThreadSummary,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import { roleMailboxId } from "@plugins/apps/plugins/mail/plugins/provider/core";
import type { MailDerivedRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import { labelBundle } from "./bundles";
import { matchRule, type MailSortRule } from "./rules";

// A message's SORT (Mail v2 design §1): its bundle and whether it needs you,
// decided once. This file is the pure half: what stage 1 decides for one
// message, and what a thread's row shows from its messages' sorts.

/**
 * `sorting`: not decided yet (stage 2 — the full read and the model — is
 * still to come; the row shows "sorting…"). `sorted`: decided.
 * (`held` and `failed` come with the hold and stage 2.)
 */
export type MailSortState = "sorting" | "sorted";

/**
 * What decided: a user rule ("Always for this sender"), a built-in rule, or
 * the sender memo. (`model` and `user` come with stage 2 and corrections.)
 */
export type MailSortBy = "rule" | "memo";

/** One message's sort, as stored. */
export type MailMessageSort = {
  messageId: string;
  state: MailSortState;
  /** The built-in bundle (a candidate while `sorting`); null: none decided. */
  bundle: string | null;
  /** Needs you (null while `sorting`). */
  needs: boolean | null;
  by: MailSortBy | null;
  /** The rule that decided (`user`, or a built-in rule's id). */
  rule: string | null;
};

/** The user's rule for a sender ("Always for this sender"). */
export type MailSenderRule = { bundle: string; needs: boolean };

/**
 * What earlier sorts of a sender taught (stage 2 writes it): the bundle its
 * model sorts agreed on, how many agreed since the last disagreement, and
 * whether its mail ever needed you or carried a fact.
 */
export type MailSenderMemo = {
  bundle: string | null;
  agreeCount: number;
  everNeeds: boolean;
  everFact: boolean;
};

/** Model sorts of a sender that must agree before its memo decides alone. */
export const MEMO_AGREE_MIN = 2;

/**
 * Whether a message is sorted at all: received mail outside Spam and Trash.
 * Sent mail and drafts never are.
 */
export function isSortable(m: MessageFacts): boolean {
  if (m.isDraft) return false;
  const boxes = new Set<string>(m.mailboxes);
  return (
    !boxes.has(roleMailboxId("sent")) &&
    !boxes.has(roleMailboxId("spam")) &&
    !boxes.has(roleMailboxId("trash"))
  );
}

/**
 * Stage 1 for one message (no I/O): the user's rule for its sender, else
 * the most specific built-in rule, else a settled sender memo. Done here
 * when nothing more can be expected of it — a user rule; a built-in rule
 * with no fact to extract; a memo of a "plain" sender (no mail of it ever
 * needed you or carried a fact). Otherwise `sorting`, keeping the candidate
 * bundle for stage 2. A likely person (no list headers, a sender the memo
 * has not seen) is never decided here.
 *
 * A Gmail label acting as a bundle is NOT stage 1's: the bundle a label
 * gives is derived at read time from the thread's labels and the setting
 * (`threadDerived`), so a toggle re-folds every row with no write.
 */
export function stage1(
  m: MessageFacts,
  ctx: {
    userRule: MailSenderRule | null;
    memo: MailSenderMemo | null;
    rules: readonly MailSortRule[];
  },
): MailMessageSort {
  const id = m.id as string;
  if (ctx.userRule) {
    return {
      messageId: id,
      state: "sorted",
      bundle: ctx.userRule.bundle,
      needs: ctx.userRule.needs,
      by: "rule",
      rule: "user",
    };
  }
  const rule = matchRule(ctx.rules, m);
  if (rule) {
    const done = rule.extract === undefined;
    return {
      messageId: id,
      state: done ? "sorted" : "sorting",
      bundle: rule.bundle,
      needs: done ? false : null,
      by: "rule",
      rule: rule.id,
    };
  }
  const memo = ctx.memo;
  if (memo && memo.bundle !== null && memo.agreeCount >= MEMO_AGREE_MIN) {
    const plain = !memo.everNeeds && !memo.everFact;
    return {
      messageId: id,
      state: plain ? "sorted" : "sorting",
      bundle: memo.bundle,
      needs: plain ? false : null,
      by: "memo",
      rule: null,
    };
  }
  return {
    messageId: id,
    state: "sorting",
    bundle: null,
    needs: null,
    by: null,
    rule: null,
  };
}

/** The `mail-bundles` setting: whether labels act as bundles, and per label. */
export type MailBundleSettings = {
  labelsAreBundles: boolean;
  labels: Readonly<Record<string, boolean>>;
};

/**
 * Whether a user label acts as a bundle: its own setting, else its nearest
 * ancestor's that has one, else `labelsAreBundles`.
 */
export function labelIsBundled(
  id: string,
  byId: ReadonlyMap<string, Mailbox>,
  settings: MailBundleSettings,
): boolean {
  for (
    let cur: Mailbox | undefined = byId.get(id);
    cur !== undefined;
    cur = cur.parentId === null ? undefined : byId.get(cur.parentId)
  ) {
    const own = settings.labels[cur.id];
    if (own !== undefined) return own;
  }
  return settings.labelsAreBundles;
}

/**
 * The bundle a thread's labels give (V13: a label wins over a built-in
 * bundle): for each of its user labels that acts as a bundle, the topmost
 * bundled label on its path (a mail under Work/Project A folds into Work
 * while Work is bundled); of those, the shallowest, then by name. Null: no
 * bundled label.
 */
export function threadLabelBundle(
  labelIds: readonly string[],
  byId: ReadonlyMap<string, Mailbox>,
  settings: MailBundleSettings,
): string | null {
  let best: { id: string; depth: number; name: string } | null = null;
  for (const id of labelIds) {
    const label = byId.get(id);
    if (!label || label.kind !== "user") continue;
    if (!labelIsBundled(id, byId, settings)) continue;
    // Walk up while the ancestor is bundled too.
    const path: Mailbox[] = [];
    for (
      let cur: Mailbox | undefined = label;
      cur !== undefined;
      cur = cur.parentId === null ? undefined : byId.get(cur.parentId)
    )
      path.push(cur);
    let top = label;
    for (const p of path) {
      if (p.kind === "user" && labelIsBundled(p.id, byId, settings)) top = p;
      else break;
    }
    const depth = path.length - 1 - path.indexOf(top);
    if (
      best === null ||
      depth < best.depth ||
      (depth === best.depth && top.name < best.name)
    )
      best = { id: top.id, depth, name: top.name };
  }
  return best === null ? null : labelBundle(best.id);
}

/**
 * A thread's derived columns from its messages' sorts (design §1.5), its
 * sortable messages (`isSortable`: received, outside Spam and Trash — the
 * ones stage 1 writes a sort for) read newest first:
 *
 * - `sortState`: `sorting` while the newest received message is not sorted
 *   (no sort yet counts as not sorted), else `sorted`;
 * - `bundle`: a bundled label first, else the newest sorted message's;
 * - `needsYou`: the newest sorted message's.
 *
 * A thread with no sortable message (only sent mail, drafts, spam or
 * trash) has none.
 */
export function threadDerived(
  s: ThreadSummary,
  sorts: ReadonlyMap<string, MailMessageSort>,
  labelBundleOf: (labelIds: readonly string[]) => string | null,
): MailDerivedRow {
  const received = s.messages.filter(isSortable);
  if (received.length === 0)
    return { bundle: null, needsYou: null, sortState: null };
  const newestFirst = [...received].sort(
    (a, b) => b.date.getTime() - a.date.getTime(),
  );
  const newest = sorts.get(newestFirst[0]!.id as string);
  const sorted = newestFirst
    .map((m) => sorts.get(m.id as string))
    .find((x) => x?.state === "sorted");
  return {
    sortState: newest?.state === "sorted" ? "sorted" : "sorting",
    bundle: labelBundleOf(s.mailboxes) ?? sorted?.bundle ?? null,
    needsYou: sorted?.needs ?? null,
  };
}
