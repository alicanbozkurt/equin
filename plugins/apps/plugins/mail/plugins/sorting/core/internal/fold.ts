import type { MailDerivedRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import { bundleFolds } from "./bundles";

/**
 * The Inbox's fold rule (Mail v2 design §3, the user's prototype
 * `proto-1795656296-rtsmk5`): the bundle a thread folds under in the Inbox,
 * or null when it keeps a row of its own there — it needs you, the user
 * pinned or locked it (`mail/pins`: a locked thread's Done is off, so a
 * bundle's Done all could never clear it), it is still being sorted or could
 * not be, or its bundle does not fold (Direct: a person's own mail). A
 * bundled label folds like a built-in bundle (the thread's `bundle`). The
 * cache composes it as the `fold` column after every deriver, so a bundle
 * row's count, its members and its Done all read one rule.
 */
export function mailInboxFoldOf(
  row: Pick<
    MailDerivedRow,
    "bundle" | "needsYou" | "sortState" | "pinned" | "locked"
  >,
): string | null {
  if (row.bundle === null) return null;
  if (row.needsYou === true || row.pinned === true || row.locked === true)
    return null;
  if (row.sortState === "sorting" || row.sortState === "failed") return null;
  return bundleFolds(row.bundle) ? row.bundle : null;
}
