import { spawn } from "node:child_process";
import { mkdir, open, rm } from "node:fs/promises";
import type { z } from "zod";
import {
  joinAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import { exists, readFile } from "@plugins/packages/plugins/timed-fs/core";
import { gatewayFollowState } from "../../data-dirs";

/**
 * Run one of this plugin's `bin/` entries as a process of its own, from
 * `served` — the slot main serves, which the caller holds
 * (`withServedMainRoot`) while this runs. The way the machine's gateway is
 * installed by the code it is built from: the binary comes from the served
 * slot's Go source, so the flags it is given (and the `database.json` it
 * reads) must come from that slot's code too, never from the caller's — a
 * convergence run started before main moved, or `./equin start` run from a
 * checkout behind or ahead of main (2026-12-02, report-1796185272-0qio4r: a
 * new binary handed `-legacy-listen`, which it no longer had, exited on its
 * argv).
 *
 * The caller and the entry are, by design, different commits' code: the
 * entry's arguments and the result it writes are a protocol across versions.
 * Change one only by adding a new entry.
 *
 * The entry writes its result (whatever `schema` reads) to the file named by
 * its last argument before it exits; no file means it died before (a signal,
 * a load error — its output says which). Its output is inherited, or handed
 * to `output` line by line once it exited (stdout and stderr both). Never
 * piped: a grandchild that inherits a pipe (a daemon a git or a build call
 * leaves behind) would keep it open, and the wait for its end with it — the
 * output goes to a file, read after the exit.
 */
export async function runServedEntry<T>(opts: {
  served: AppPath;
  /** The entry, repo-relative: joined onto `served`, never onto this checkout. */
  entry: string;
  /** Its arguments; the result file is appended as the last one. */
  args: readonly string[];
  schema: z.ZodType<T>;
  output: "inherit" | ((line: string) => void);
}): Promise<{ result: T; exitedOk: boolean; how: string; entry: AppPath }> {
  const entry = joinAppPath(opts.served, opts.entry);
  if (!(await exists(entry))) {
    // Main serves a commit from before the entry (or it moved). Its own
    // `./equin start`, run from that slot, installs a launch of one tree.
    throw new Error(
      `main's served slot ${opts.served} has no ${opts.entry} (it predates it, or the entry moved). Run \`./equin\` from that slot instead (cd ${opts.served} && ./equin start …): its code and its gateway are one tree.`,
    );
  }
  await mkdir(gatewayFollowState.path, { recursive: true });
  const name = opts.entry.split("/").at(-1)!.replace(/\.ts$/, "");
  const resultFile = gatewayFollowState.file(
    `${name}-outcome.${process.pid}.json`,
  );
  await rm(resultFile, { force: true });
  const output = opts.output;
  const outputFile = gatewayFollowState.file(
    `${name}-output.${process.pid}.log`,
  );
  let exit: { code: number | null; signal: NodeJS.Signals | null };
  if (output === "inherit") {
    exit = await runChild(entry, opts, resultFile, "inherit");
  } else {
    const out = await open(outputFile, "w");
    try {
      exit = await runChild(entry, opts, resultFile, [
        "ignore",
        out.fd,
        out.fd,
      ]);
    } finally {
      await out.close();
    }
    try {
      for (const line of (await readFile(outputFile, "utf-8")).split("\n")) {
        if (line !== "") output(line);
      }
    } finally {
      await rm(outputFile, { force: true });
    }
  }
  try {
    const how = exit.signal ?? `with code ${exit.code}`;
    if (!(await exists(resultFile))) {
      throw new Error(`${entry} exited ${how} without a result`);
    }
    const result = opts.schema.parse(
      JSON.parse(await readFile(resultFile, "utf-8")),
    );
    return { result, exitedOk: exit.code === 0, how, entry };
  } finally {
    await rm(resultFile, { force: true });
  }
}

function runChild(
  entry: AppPath,
  opts: { served: AppPath; args: readonly string[] },
  resultFile: string,
  stdio: "inherit" | ["ignore", number, number],
): Promise<{ code: number | null; signal: NodeJS.Signals | null }> {
  const child = spawn(process.execPath, [entry, ...opts.args, resultFile], {
    cwd: opts.served,
    stdio,
  });
  return new Promise((resolve, reject) => {
    child.once("error", reject);
    // `exit`, not `close`: no pipe is open, so nothing is left to drain.
    child.once("exit", (code, signal) => resolve({ code, signal }));
  });
}
