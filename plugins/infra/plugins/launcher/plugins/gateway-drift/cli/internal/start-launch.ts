import { z } from "zod";
import {
  asAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { withServedMainRoot } from "@plugins/infra/plugins/git/plugins/main-slots/core";
import { cliExecContext } from "@plugins/infra/plugins/jobs/plugins/supervised-job/cli";
import {
  gatewayLaunchSpec,
  type GatewayLaunchSpec,
} from "@plugins/infra/plugins/launcher/server";
import {
  BundleWriteRefusedError,
  machineMacosAppHost,
} from "@plugins/infra/plugins/launcher/plugins/login-services/machine";
import { errorLines } from "../../core";
import {
  adoptGatewayLaunch,
  holdGatewayBuild,
  prepareMainGateway,
} from "./main-gateway";
import { runServedEntry } from "./served-entry";

/**
 * The entry `start`'s gateway launch is derived by (`bin/start-launch.ts`),
 * repo-relative: joined onto the SERVED slot. A path mention of this plugin,
 * so `./equin plugin move` rewrites it with the plugin.
 */
const START_LAUNCH_ENTRY =
  "plugins/infra/plugins/launcher/plugins/gateway-drift/bin/start-launch.ts";

/**
 * What `start` asks for: `plan` — the launch main's gateway would get, nothing
 * applied (`start` on a running gateway, to say whether it is stale); `adopt`
 * — the same, applied: the binary installed into the equin app (macOS),
 * `database.json` written, and the build held as the machine's gateway.
 */
export const StartLaunchModeSchema = z.enum(["plan", "adopt"]);
export type StartLaunchMode = z.infer<typeof StartLaunchModeSchema>;

/**
 * The entry's result — written by one commit's code and read by another's
 * (the served slot's entry, the caller's `start`): change it only by adding a
 * new entry.
 */
const StartLaunchResultSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("prepared"),
    gateway: z.object({ dir: z.string(), identity: z.string() }),
    spec: z.object({
      argv: z.array(z.string()).min(1),
      cwd: z.string(),
      env: z.record(z.string(), z.string()),
      stdioLog: z.string(),
      logsDir: z.string(),
    }),
  }),
  /** macOS refused the write into the equin app (`BundleWriteRefusedError`). */
  z.object({
    kind: z.literal("bundle-refused"),
    bundle: z.string(),
    component: z.string(),
    cause: z.string(),
  }),
  z.object({ kind: z.literal("threw"), error: z.array(z.string()) }),
]);
export type StartLaunchResult = z.infer<typeof StartLaunchResultSchema>;

/** Main's gateway launch as `start` installs it, derived by the code main serves. */
export interface StartLaunch {
  /** The `gateway-binary` build the launch runs. */
  gateway: { dir: string; identity: string };
  /** The launch itself: written as the login service's job, or spawned. */
  spec: GatewayLaunchSpec;
}

/**
 * Main's gateway launch for `./equin start`, derived by the code main SERVES
 * (`bin/start-launch.ts` run from main's served slot, held shared while it
 * runs), whichever checkout runs `start`. The binary is built from the served
 * slot's Go source; its flags, environment and `database.json` come from that
 * slot's code too, so a `start` run from a checkout behind or ahead of main
 * (the health row's Update remedy, often an agent worktree) cannot hand main's
 * binary its own flags — the mismatch that failed main's gateway update on
 * 2026-12-02 (report-1796185272-0qio4r, `-legacy-listen`).
 *
 * Its log lines go to `log`. A refused write into the equin app comes back as
 * the `BundleWriteRefusedError` it was; any other failure throws with the
 * entry's error lines.
 */
export async function prepareMainGatewayInServedMain(opts: {
  mode: StartLaunchMode;
  logLevel: string;
  port: number;
  log: (line: string) => void;
}): Promise<StartLaunch> {
  return withServedMainRoot("exec-child", "gateway-build", async (served) => {
    const { result, exitedOk, how, entry } = await runServedEntry({
      served,
      entry: START_LAUNCH_ENTRY,
      args: [opts.mode, opts.logLevel, String(opts.port), served],
      schema: StartLaunchResultSchema,
      output: opts.log,
    });
    switch (result.kind) {
      case "threw":
        throw new Error(
          `main's gateway launch (${entry}) failed: ${result.error.join("\n")}`,
        );
      case "bundle-refused":
        throw new BundleWriteRefusedError(
          asAppPath(result.bundle),
          result.component,
          new Error(result.cause),
        );
      case "prepared":
        if (!exitedOk) {
          throw new Error(`main's gateway launch (${entry}) exited ${how}`);
        }
        return {
          gateway: result.gateway,
          spec: { ...result.spec, stdioLog: asAppPath(result.spec.stdioLog) },
        };
    }
  });
}

/**
 * The entry's body (`bin/start-launch.ts`), run by the served slot's code:
 * prepare main's gateway, apply it when `adopt` (and hold its build: `start`
 * has no way back to offer — a person runs it and reads its failure — so the
 * hold moves at once, unlike the follow's), and derive the launch spec.
 */
export async function deriveStartLaunch(opts: {
  mode: StartLaunchMode;
  logLevel: string;
  port: number;
  /** Main's served slot, held by the `start` that spawned this. */
  servedHeld: AppPath;
  log: (line: string) => void;
}): Promise<StartLaunchResult> {
  try {
    const app = machineMacosAppHost({ exec: cliExecContext() }, opts.log);
    const prepared = await prepareMainGateway({
      logLevel: opts.logLevel,
      port: opts.port,
      servedHeld: opts.servedHeld,
      app,
      log: opts.log,
    });
    let launch = prepared.launch;
    if (opts.mode === "adopt") {
      launch = await adoptGatewayLaunch(prepared, app, opts.log);
      await holdGatewayBuild(prepared.gateway);
    }
    return {
      kind: "prepared",
      gateway: {
        dir: prepared.gateway.dir,
        identity: prepared.gateway.identity,
      },
      spec: gatewayLaunchSpec(launch),
    };
  } catch (err) {
    if (err instanceof BundleWriteRefusedError) {
      return {
        kind: "bundle-refused",
        bundle: err.bundle,
        component: err.component,
        cause:
          err.cause instanceof Error ? err.cause.message : String(err.cause),
      };
    }
    // Handed back to `start`, which rethrows it. Printed here too, with its stack.
    console.error(err);
    return { kind: "threw", error: errorLines(err) };
  }
}
