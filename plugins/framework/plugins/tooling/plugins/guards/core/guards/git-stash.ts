import { defineGuard } from "../define-guard";
import { classifyRepo, readGitInvocation } from "../git-target";
import { findCall, type ShellCall } from "../parse-shell";
import type { BashInput } from "../types";
import { envName } from "@plugins/infra/plugins/launcher/plugins/env-names/core";

/**
 * Refuses the `git stash` subcommands that write or read the shared stash stack.
 *
 * Compensates for: the stash stack is shared across worktrees (git design; no
 * per-worktree stash). `refs/stash` lives in the common git dir, so every
 * checkout of the repo — main and each agent worktree — pushes onto and pops
 * from ONE stack. On 2026-12-04 an agent rebasing ran `git stash pop` while
 * another session's entry sat on top, and git applied that session's changes
 * into its checkout (task-1796415777). No API of ours can make the stack
 * per-worktree; the repo's own paths already never use it (push's rebase-first
 * stub and one-commit carry uncommitted work as a temporary commit), so the
 * guard only keeps agents on that same recipe.
 *
 * Left alone: `list` / `show` (reads, harmless), `create` (makes a commit
 * object, touches no ref) and `apply <sha>` with an explicit commit id (reads
 * that object, not the stack).
 */
const STACK_SUBCOMMANDS = new Set([
  "push",
  "save",
  "pop",
  "apply",
  "drop",
  "clear",
  "store",
  "branch",
]);
const PATCH = `$${envName("SCRATCH")}/wip.patch`;
const COMMIT_ID = /^[0-9a-f]{7,64}$/i;

/** The stash subcommand a call runs, or null when it leaves the stack alone. */
export function stackStashOp(stashArgs: readonly string[]): string | null {
  const first = stashArgs[0];
  // Bare `git stash`, or `git stash -u -m …`: an implicit push.
  if (first === undefined || first.startsWith("-")) return "push";
  if (!STACK_SUBCOMMANDS.has(first)) return null;
  if (first === "apply") {
    const operands = stashArgs.slice(1).filter((a) => !a.startsWith("-"));
    if (operands.length === 1 && COMMIT_ID.test(operands[0]!)) return null;
  }
  return first;
}

function stashArgsOf(call: ShellCall): string[] | null {
  const git = readGitInvocation(call);
  if (git.subcommand !== "stash") return null;
  // The subcommand is the first non-option token; global option VALUES
  // (`-c k=v`, `-C dir`) are never the literal `stash` the reader returned.
  const at = call.args.indexOf("stash");
  return call.args.slice(at + 1);
}

export const gitStashGuard = defineGuard<BashInput>({
  name: "git-stash",
  matcher: "Bash",
  check(input, ctx) {
    const cmd = input.command;
    if (!cmd) return null;

    const call = findCall(
      cmd,
      (c) => {
        if (c.name !== "git") return false;
        const args = stashArgsOf(c);
        if (!args) return false;
        const git = readGitInvocation(c);
        // Only an equin repo: its worktrees are many sessions'. Unplaceable
        // spellings are treated as equin, as git-push does.
        const ours =
          git.repo.kind === "unknown" ||
          classifyRepo(git.repo.path).kind !== "other";
        if (!ours) return false;
        return stackStashOp(args) !== null;
      },
      ctx.cwd,
    );
    if (!call) return null;
    const op = stackStashOp(stashArgsOf(call)!);

    return {
      blocked: `\`git stash ${op}\` is not allowed in an equin checkout: the stash stack is shared by every worktree.`,
      why:
        "refs/stash lives in the common git dir, so main and every agent worktree push onto and pop from ONE stack, " +
        "while other sessions use it concurrently. On 2026-12-04 an agent's `git stash pop` applied another session's " +
        "entry into its own checkout.",
      hint:
        "Set uncommitted work aside as a temporary commit instead: `git add -A && git commit -m tmp`, then " +
        '`git rebase origin/main` (resolve, `git rebase --continue`). Keep it committed — `./equin push -m "…"` ' +
        "lands the branch as ONE commit, so the temporary one never reaches main — or undo it with " +
        "`git reset HEAD~1` to get the changes back uncommitted. To run something without part of your change: " +
        `\`git diff -- <files> > "${PATCH}" && git checkout -- <files>\`, then ` +
        `\`git apply "${PATCH}"\`. Reading is fine: \`git stash list\` / \`show\`.`,
    };
  },
});
