import type { CliAction } from "@plugins/framework/plugins/cli/core";
import { maintainRepo } from "./internal/maintain";

const run: CliAction<[], Record<string, never>> = async () => {
  await maintainRepo((line) => console.log(`[git-maintenance] ${line}`));
};

export default run;
