// Main's gateway follow, as a process of its own: started by main's
// convergence run from the slot main serves (`followMainGatewayInServedMain`
// in cli/internal/served-follow.ts says why), so the gateway binary it builds
// and the flags it derives are one tree's. Arguments: the checkout the run
// deploys, the run's own pid, and the file to write the result to — the
// outcome, or the error it threw (then it exits 1).
import { writeFile } from "node:fs/promises";
import {
  followMainGateway,
  type FollowResult,
} from "@plugins/infra/plugins/launcher/plugins/gateway-drift/cli";
import { errorLines } from "@plugins/infra/plugins/launcher/plugins/gateway-drift/core";

const [checkout, deployRunPid, outcomeFile] = process.argv.slice(2);
if (
  checkout === undefined ||
  deployRunPid === undefined ||
  outcomeFile === undefined ||
  !/^\d+$/.test(deployRunPid)
) {
  throw new Error(
    "usage: follow.ts <checkout> <deploy run pid> <outcome file>",
  );
}
let result: FollowResult;
try {
  result = {
    kind: "followed",
    outcome: await followMainGateway({
      checkout,
      deployRunPid: Number(deployRunPid),
      log: (line) => {
        console.log(`[converge ${new Date().toISOString()}] ${line}`);
      },
    }),
  };
} catch (err) {
  // Handed back to the convergence run, which rethrows it: its record names
  // the cause. Printed here too, with its stack.
  console.error(err);
  result = { kind: "threw", error: errorLines(err) };
}
await writeFile(outcomeFile, `${JSON.stringify(result)}\n`);
if (result.kind === "threw") process.exitCode = 1;
