// Main's gateway launch for `./equin start`, as a process of its own: started
// by `start` from the slot main serves (`prepareMainGatewayInServedMain` in
// cli/internal/start-launch.ts says why), so the gateway binary it builds and
// the launch it derives are one tree's. Arguments: plan | adopt, the log
// level, the port, the served slot `start` holds, and the file to write the result to (exit 1 when it is a
// failure).
import { writeFile } from "node:fs/promises";
import { asAppPath } from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import {
  deriveStartLaunch,
  StartLaunchModeSchema,
} from "@plugins/infra/plugins/launcher/plugins/gateway-drift/cli";

const [mode, logLevel, port, served, resultFile] = process.argv.slice(2);
if (
  mode === undefined ||
  logLevel === undefined ||
  port === undefined ||
  served === undefined ||
  resultFile === undefined ||
  !/^\d+$/.test(port)
) {
  throw new Error(
    "usage: start-launch.ts <plan|adopt> <log level> <port> <served slot> <result file>",
  );
}
const result = await deriveStartLaunch({
  mode: StartLaunchModeSchema.parse(mode),
  logLevel,
  port: Number(port),
  servedHeld: asAppPath(served),
  log: (line) => {
    console.log(line);
  },
});
await writeFile(resultFile, `${JSON.stringify(result)}\n`);
if (result.kind !== "prepared") process.exitCode = 1;
