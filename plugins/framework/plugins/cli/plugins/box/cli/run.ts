/** `./equin box run '<command>'` — see `./index.ts`. */
import type { CliAction } from "@plugins/framework/plugins/cli/core";
import type { BoxOptions } from "./index";
import { asCli, emit, runOnBox } from "./internal/session";

const run: CliAction<[string], BoxOptions> = (command, opts) =>
  asCli(async () =>
    emit(await runOnBox({ site: opts.site, command: () => command }), opts.out),
  );

export default run;
