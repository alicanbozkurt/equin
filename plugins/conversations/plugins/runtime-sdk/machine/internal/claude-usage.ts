import {
  joinAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { mkdir, rename, writeFile } from "node:fs/promises";
import { readdir, readFile } from "@plugins/packages/plugins/timed-fs/core";
import { dirname } from "node:path";
import { acquireDirWatch } from "@plugins/infra/plugins/file-watcher/server";
import { serveValue } from "@plugins/network/plugins/live/machine";
import { readSystemLogin } from "@plugins/infra/plugins/claude-cli/plugins/accounts/machine";
import { onClaudeCodeProbed } from "@plugins/infra/plugins/claude-cli/plugins/availability/server";
import {
  claudeUsage,
  ClaudeUsageFileSchema,
  usageOfCurrentLogin,
  type ClaudeUsage,
  type ClaudeUsageFile,
  type ClaudeUsageRead,
} from "../../core";
import { claudeUsageDir } from "../../data-dirs";

const USAGE_FILE = /^(.+)\.json$/;

/**
 * Every account's last report: one `<accountId>.json` per account — the
 * system account's only while it is the computer's current login's
 * ({@link usageOfCurrentLogin}).
 */
export async function readClaudeUsage(): Promise<ClaudeUsageRead> {
  const dir = await claudeUsageDir.ensure();
  const login = await readSystemLogin();
  const currentLogin = login.kind === "signed-in" ? login.accountUuid : null;
  const byAccount: Record<string, ClaudeUsage> = {};
  for (const name of await readdir(dir)) {
    // The rename's temp file is `<file>.<pid>.tmp`.
    const id = USAGE_FILE.exec(name)?.[1];
    if (!id) continue;
    let text: string;
    try {
      text = await readFile(joinAppPath(dir, name), "utf8");
    } catch (err) {
      // Replaced between the listing and the read: the watch reads it again.
      if ((err as NodeJS.ErrnoException).code === "ENOENT") continue;
      throw err;
    }
    const usage = usageOfCurrentLogin(
      id,
      ClaudeUsageFileSchema.parse(JSON.parse(text)),
      currentLogin,
    );
    if (usage) byAccount[id] = usage;
  }
  return { byAccount };
}

/**
 * Overwrite an account's usage file whole, through a rename, so a reader never
 * sees half of it — what an on-demand read records (the agent writes the same
 * way from its own process, `bin/agent.ts`).
 */
export async function writeClaudeUsageFile(
  path: AppPath,
  usage: ClaudeUsageFile,
): Promise<void> {
  await mkdir(dirname(path), { recursive: true });
  // One write per account at a time (usage-probe's in-flight dedupe), so the
  // per-process temp name is never written twice at once.
  const tmp = `${path}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(usage));
  await rename(tmp, path);
}

/**
 * `runtime-sdk.claude-usage`: re-read whenever an agent of any namespace
 * rewrites an account's usage file (the directory holds nothing else but the
 * renames' temp files), and after every Claude Code probe — the moment a new
 * login of the computer is seen, whose limits no file may hold yet (the
 * probe's own usage read writes them when it can).
 */
export const claudeUsageServed = serveValue(claudeUsage, {
  source: "external",
  changes: "notified",
  throttleMs: 250,
  loader: readClaudeUsage,
  whileSubscribed: async (_params, notify) => {
    const release = await acquireDirWatch({
      dir: await claudeUsageDir.ensure(),
      scope: "subtree",
      onChange: () => notify(),
    });
    const unprobed = onClaudeCodeProbed(() => notify());
    // A write between the first read and the watch opening produced no event.
    notify();
    return () => {
      unprobed();
      release();
    };
  },
});
