import { afterAll, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createContext } from "../context";
import type { Verdict } from "../types";
import { gitStashGuard, stackStashOp } from "./git-stash";

const root = mkdtempSync(join(tmpdir(), "git-stash-guard-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

// An equin worktree: a `.git` FILE plus the CLI entry.
const equinRepo = join(root, "equin-wt");
mkdirSync(join(equinRepo, "plugins/framework/plugins/cli/bin"), {
  recursive: true,
});
writeFileSync(join(equinRepo, ".git"), "gitdir: elsewhere\n");
writeFileSync(join(equinRepo, "equin"), "#!/bin/sh\n");
writeFileSync(
  join(equinRepo, "plugins/framework/plugins/cli/bin/index.ts"),
  "",
);

const other = join(root, "other-repo");
mkdirSync(join(other, ".git"), { recursive: true });

const blocks = (command: string, cwd = equinRepo) =>
  (gitStashGuard.check({ command }, createContext(cwd)) as Verdict).kind ===
  "deny";

describe("git-stash guard", () => {
  test("refuses every subcommand that touches the shared stack", () => {
    for (const cmd of [
      "git stash",
      "git stash -u",
      "git stash -u -m tag",
      "git stash push -u -m tag",
      "git stash save wip",
      "git stash pop",
      "git stash pop stash@{1}",
      "git stash apply",
      "git stash apply stash@{0}",
      "git stash drop stash@{0}",
      "git stash clear",
      "git stash store abc1234",
      "git stash branch b",
    ]) {
      expect(blocks(cmd)).toBe(true);
    }
  });

  test("leaves the reads and the stack-free forms alone", () => {
    for (const cmd of [
      "git stash list",
      "git stash show -p stash@{0}",
      "git stash create",
      "git stash apply 3f9a2b1c0d4e5f60718293a4b5c6d7e8f9012345",
      "git status",
      "git add -A && git commit -m tmp && git rebase origin/main",
    ]) {
      expect(blocks(cmd)).toBe(false);
    }
  });

  test("found anywhere in a chain, and through -C / -c", () => {
    expect(
      blocks("git fetch origin main && git stash && git rebase origin/main"),
    ).toBe(true);
    expect(blocks(`git -C ${equinRepo} stash pop`, other)).toBe(true);
    expect(blocks("git -c core.x=1 stash pop")).toBe(true);
  });

  test("another repository's stash is its own business", () => {
    expect(blocks("git stash pop", other)).toBe(false);
    expect(blocks(`cd ${other} && git stash`)).toBe(false);
  });

  test("an unplaceable repository is treated as equin", () => {
    expect(blocks(`git --git-dir=${other}/.git stash pop`, other)).toBe(true);
  });

  test("the denial names the temporary-commit recipe", () => {
    const v = gitStashGuard.check(
      { command: "git stash pop" },
      createContext(equinRepo),
    ) as Verdict;
    expect(JSON.stringify(v)).toContain("git commit -m tmp");
  });

  test("stackStashOp names the implicit push", () => {
    expect(stackStashOp([])).toBe("push");
    expect(stackStashOp(["--keep-index"])).toBe("push");
    expect(stackStashOp(["list"])).toBeNull();
  });
});
