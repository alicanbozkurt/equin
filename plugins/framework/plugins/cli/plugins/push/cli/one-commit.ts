import {
  CONVERSATION_TRAILER,
  trailerArg,
  trailerPlaceholder,
} from "@plugins/infra/plugins/git/plugins/commit-trailers/core";
import { trailerArgs } from "./attribution";
import { exec, run, runAllowFail } from "./git";

/**
 * A push with `-m` lands the branch's OWN work as ONE commit: that message,
 * every landing trailer, the whole change of `main..HEAD`.
 *
 * Why. The commits on a branch are not what a push lands on purpose: the
 * change is the branch's TREE, and `-m` is its message. Any other commit of
 * the branch's own is scaffolding — the temporary commit an agent makes to
 * carry uncommitted work through `git rebase origin/main`, or the commit an
 * earlier push refused after its commit step (the test gate) left behind.
 * Replayed one by one, they reached main as commits of their own: on
 * 2026-12-01 `8a3f738eab` "wip: mail done all + pins" landed with most of a
 * change's code, its real message on the commit after it
 * (task-1796142280-ja8c2o). Landing the tree under the message leaves such a
 * commit no way to reach main, whatever made it.
 *
 * Called once the branch is in landing shape (it contains `main`), so `main`
 * is HEAD's base and the soft reset keeps the branch's tree exactly as it is —
 * not the reset onto main the guard forbids, which moves a branch that does
 * NOT contain main and stages a deletion of what main gained.
 *
 * Lands as it is (`as-is`): a branch with merge commits, or holding a commit
 * that is not its own — reachable from a remote's main or a tag, i.e. an
 * upstream update (`./equin upstream merge` fast-forwards a branch with
 * nothing of its own onto upstream's release, no merge commit). Rewriting
 * those would take upstream's shas off main, and the next update would
 * re-present them as conflicts (push's arm 1).
 *
 * The conversations that made the branch's commits stay named: the new commit
 * carries every `Equin-Conversation` they carried, the pushing session's first
 * (the ledger reads the first). Authorship becomes the pusher's.
 */
export async function landAsOneCommit(input: {
  message: string;
  trailers: readonly string[];
  /** The pushing session's conversation (`EQUIN_CONVERSATION_ID`), if any. */
  conversationId: string | undefined;
  /** The env the commit runs with (push's own, post-rewrite suppressed). */
  env: Record<string, string | undefined>;
  /** The checkout; the process's own cwd when unset. */
  cwd?: string;
}): Promise<"none" | "one" | "as-is"> {
  const { cwd } = input;
  const contains = await runAllowFail(
    ["git", "merge-base", "--is-ancestor", "main", "HEAD"],
    cwd,
  );
  if (contains.exitCode !== 0)
    throw new Error(
      "landAsOneCommit: the branch does not contain main — it must be in landing shape first.",
    );
  const commits = await readBranchCommits(cwd);
  if (commits.all === 0) return "none";
  if (commits.merges > 0 || commits.own !== commits.all) return "as-is";

  const conversations = await branchConversations(cwd);
  const named = [
    ...(input.conversationId ? [input.conversationId] : []),
    ...conversations.filter((c) => c !== input.conversationId),
  ];

  // The branch's commits all go; its tree stays, staged, on top of main.
  const before = await run(["git", "rev-parse", "HEAD"], cwd);
  await exec(["git", "reset", "-q", "--soft", "main"], cwd);
  const unchanged = await runAllowFail(
    ["git", "diff", "--cached", "--quiet"],
    cwd,
  );
  // Commits that add up to nothing (a change and its revert) land nothing.
  if (unchanged.exitCode === 0) return "none";
  const committed = await runAllowFail(
    [
      "git",
      "commit",
      "-q",
      "-m",
      input.message,
      ...trailerArgs([
        ...input.trailers,
        ...named.map((c) => trailerArg(CONVERSATION_TRAILER, c)),
      ]),
    ],
    cwd,
    input.env,
  );
  if (committed.exitCode !== 0) {
    console.error(
      [
        `Could not commit the branch as one commit. It now sits on main with its whole`,
        `change staged; nothing was lost. Its commits before this step end at ${before}`,
        `('git reset --soft ${before}' puts them back). Re-run ./equin push -m "<message>".`,
      ].join("\n"),
    );
    process.exit(1);
  }
  return "one";
}

/**
 * `main..HEAD` counted three ways: every commit, the merges, and the branch's
 * OWN — reachable from no remote's main (the conversation-trailer check's
 * "own") and no tag (an upstream release merged by its tag).
 */
export async function readBranchCommits(
  cwd?: string,
): Promise<{ all: number; merges: number; own: number }> {
  const count = async (args: string[]): Promise<number> => {
    const n = Number(await run(["git", "rev-list", "--count", ...args], cwd));
    if (!Number.isInteger(n))
      throw new Error(`Could not count git rev-list ${args.join(" ")}.`);
    return n;
  };
  return {
    all: await count(["main..HEAD"]),
    merges: await count(["--merges", "main..HEAD"]),
    own: await count([
      "HEAD",
      "--not",
      "main",
      "--glob=refs/remotes/*/main",
      "--tags",
    ]),
  };
}

/** The conversations the branch's commits name, oldest first, each once. */
async function branchConversations(cwd?: string): Promise<string[]> {
  const out = await run(
    [
      "git",
      "log",
      "--reverse",
      `--format=${trailerPlaceholder(CONVERSATION_TRAILER, { separator: "%x1f" })}`,
      "main..HEAD",
    ],
    cwd,
  );
  const seen = new Set<string>();
  for (const value of out.split(/[\n\x1f]/)) {
    const v = value.trim();
    if (v) seen.add(v);
  }
  return [...seen];
}
