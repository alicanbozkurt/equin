import { runGit } from "@plugins/primitives/plugins/commit-list/server";
import { ensureMainWorktreeRoot } from "@plugins/infra/plugins/worktree/server";
import { hashHex } from "@plugins/packages/plugins/string-hash/core";

/**
 * A digest of every `refs/tags/*` name and the object it points at — loose
 * and packed alike, as git itself lists them (one `for-each-ref`, ~40 ms).
 * The git-watcher.tags value's answer, and the baseline the watcher compares
 * every tags signal against before it announces one (./watcher.ts).
 */
export async function readTagsDigest(): Promise<string> {
  const listing = await runGit(
    ["for-each-ref", "--format=%(refname) %(objectname)", "refs/tags/"],
    await ensureMainWorktreeRoot(),
  );
  return hashHex(listing);
}
