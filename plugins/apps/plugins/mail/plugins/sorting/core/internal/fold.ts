import type { MailDerivedRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import { bundleFolds } from "./bundles";

/**
 * The Inbox's fold rule (Mail v2 design §3, the user's prototype
 * `proto-1795656296-rtsmk5`): the bundle a thread folds under in the Inbox,
 * or null when it keeps a row of its own there — it needs you, the user
 * pinned it (`mail/pins`), it is still being sorted or could not be, or its
 * bundle does not fold (Direct: a person's own mail). A locked thread stays
 * in its bundle: Lock only turns its Done off (a bundle's Done all leaves it
 * there), only Pin takes a thread out of its bundle. A
 * bundled label folds like a built-in bundle (the thread's `bundle`). The
 * cache composes it as the `fold` column after every deriver, so a bundle
 * row's count, its members and its Done all read one rule.
 */
export function mailInboxFoldOf(
  row: Pick<MailDerivedRow, "bundle" | "needsYou" | "sortState" | "pinned">,
): string | null {
  if (row.bundle === null) return null;
  if (row.needsYou === true || row.pinned === true) return null;
  if (row.sortState === "sorting" || row.sortState === "failed") return null;
  return bundleFolds(row.bundle) ? row.bundle : null;
}
