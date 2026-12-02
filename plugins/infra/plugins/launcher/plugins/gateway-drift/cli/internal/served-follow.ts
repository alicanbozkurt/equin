import type { AppPath } from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { withServedMainRoot } from "@plugins/infra/plugins/git/plugins/main-slots/core";
import { FollowResultSchema, type GatewayFollowOutcome } from "./follow";
import { runServedEntry } from "./served-entry";

/**
 * The follow's entry (`bin/follow.ts`), repo-relative: joined onto the SERVED
 * slot, never onto this code's own checkout. A path mention of this plugin,
 * so `./equin plugin move` rewrites it with the plugin.
 */
const FOLLOW_ENTRY =
  "plugins/infra/plugins/launcher/plugins/gateway-drift/bin/follow.ts";

/**
 * Bring the machine's gateway onto main's ({@link followMainGateway}), run by
 * the code main SERVES: the follow is started as a process of its own from
 * main's served slot (`infra/git/main-slots`), held shared while it runs.
 *
 * Why not in this process: main's convergence run is started from the slot
 * main served when it began, and its builds move main onto the next commit.
 * The follow builds the gateway from the served slot's Go source, while the
 * flags it hands that binary are derived by the code that runs it — in this
 * process, the PREVIOUS commit's. 2026-12-02 (report-1796185272-0qio4r):
 * c48b565c06 removed the gateway's `-legacy-listen`; the follow run by its
 * parent's code still derived that flag, saw no listen-set change, and handed
 * the new binary over with it — the new gateway exited on its argv ("flag
 * provided but not defined") and the update rolled back. Run from the served
 * slot, the binary and its flags are one tree's.
 *
 * Its log lines reach this run's output (stdio inherited); its outcome comes
 * back as a file. A follow that exits non-zero throws here, with its output
 * already printed.
 */
export async function followMainGatewayInServedMain(opts: {
  /** The checkout this convergence run deploys. */
  checkout: string;
}): Promise<GatewayFollowOutcome> {
  return withServedMainRoot("exec-child", "gateway-follow", (served) =>
    runFollow(served, opts.checkout),
  );
}

async function runFollow(
  served: AppPath,
  checkout: string,
): Promise<GatewayFollowOutcome> {
  const { result, exitedOk, how, entry } = await runServedEntry({
    served,
    entry: FOLLOW_ENTRY,
    args: [checkout, String(process.pid)],
    schema: FollowResultSchema,
    output: "inherit",
  });
  if (result.kind === "threw") {
    throw new Error(
      `the gateway follow (${entry}) failed: ${result.error.join("\n")}`,
    );
  }
  if (!exitedOk) {
    throw new Error(`the gateway follow (${entry}) exited ${how}`);
  }
  return result.outcome;
}
