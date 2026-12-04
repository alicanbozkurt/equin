import { basename } from "node:path";
import type { CliAction } from "@plugins/framework/plugins/cli/core";
import { getWorktreeRoot } from "@plugins/infra/plugins/spawn/core";
import { startBackend } from "@plugins/infra/plugins/worktree/plugins/backend-hold/server";
import { forkFromMain } from "@plugins/framework/plugins/cli/plugins/db/plugins/refork/cli";

// The fork itself — exclusions, backend hold, drop, fork, findings — is
// `forkFromMain` (`db/refork`), shared with `./equin build`'s re-fork of a
// worktree database that applied a migration its branch rewrote. Here: the
// command's own target and the deploy start that ends the hold.
const run: CliAction<[string | undefined], { replace?: boolean }> = async (
  target,
  opts,
) => {
  const root = await getWorktreeRoot();
  const name = target ?? basename(root);
  const replace = opts.replace === true;
  const { outcome, held } = await forkFromMain({ root, name, replace });
  if (held !== null) await startBackend(held);
  console.log(
    outcome.kind === "already-present"
      ? `DB "${name}" already existed — nothing to do (--replace forks it afresh).`
      : `DB "${name}" ready.${replace ? " Run ./equin build to apply this branch's migrations to it." : ""}`,
  );
};

export default run;
