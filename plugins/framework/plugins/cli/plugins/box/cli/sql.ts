/** `./equin box sql '<sql>'` — see `./index.ts`. */
import type { CliAction } from "@plugins/framework/plugins/cli/core";
import { deriveInstall } from "@plugins/apps/plugins/deploy/plugins/deployments/core";
import { INSPECT_SQL_PATH } from "@plugins/apps/plugins/deploy/plugins/box-access/core";
import type { BoxOptions } from "./index";
import { asCli, emit, runOnBox } from "./internal/session";

const run: CliAction<[string], BoxOptions> = (sql, opts) =>
  asCli(async () =>
    emit(
      await runOnBox({
        site: opts.site,
        // The one command the inspect account may run as the run user
        // (sudoers): the SQL travels on stdin, never in an argv.
        command: (c) =>
          `sudo -n -u ${deriveInstall(c).runUser} ${INSPECT_SQL_PATH} ${c}`,
        stdin: sql,
      }),
      opts.out,
    ),
  );

export default run;
