import { defineBuildStep } from "@plugins/framework/plugins/cli/plugins/build/plugins/build-steps/cli";
import { GIT } from "@plugins/infra/plugins/paths/server";
import { spawnExpectOk } from "@plugins/infra/plugins/spawn/core";

// git's auto-maintenance off in the shared repo config, self-healed by every
// build like the build's own repo config. The hourly git-maintenance.run job
// owns the object store instead (this plugin's server/): an auto run starts at
// normal priority from whichever command wrote objects — a fetch, a rebase, a
// commit in any of ~30 worktrees — and git never expires the lock a killed one
// leaves, which silently stopped every auto run from 2026-11-22 to 12-01 (102k
// loose objects; cold `git diff` 1.5 s against 0.1–0.2 s warm).
//
// `--local` both ways: the repo's common `.git/config`, which every worktree
// reads. A worktree's own `config.worktree` (extensions.worktreeConfig is on)
// could still set it back for that worktree; nothing of ours writes this key
// there.
const KEY = "maintenance.auto";
const VALUE = "false";
const GIT_TIMEOUT_MS = 60_000;

export default [
  defineBuildStep({
    id: "gitAutoMaintenanceOff",
    owner: "infra/git/repo-maintenance",
    label: "git auto-maintenance off",
    phase: "dependencies",
    run: async ({ root, log }) => {
      const read = await spawnExpectOk(
        [GIT, "-C", root, "config", "--local", "--get", "--default", "", KEY],
        { timeoutMs: GIT_TIMEOUT_MS },
      );
      const current = read.stdout.trim();
      if (current === VALUE) return;
      await spawnExpectOk([GIT, "-C", root, "config", "--local", KEY, VALUE], {
        timeoutMs: GIT_TIMEOUT_MS,
      });
      log(
        `Fixed ${KEY}: was ${current ? `"${current}"` : "unset"}, now "${VALUE}" (the git-maintenance.run job owns the object store)`,
      );
    },
  }),
];
