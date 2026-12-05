import { describe, expect, it } from "bun:test";
import type { ReportInput } from "@plugins/reports/core";
import { HARD_KILL_EXIT_CODE } from "@plugins/infra/plugins/jobs/plugins/supervised-job/core";
import { failureLines, refusalLines } from "../../core/refusal";
import { verbFailure, type VerbEnding } from "./verb-outcome";
import {
  DEPLOY_SCRIPT_FAULT_KIND,
  deployScriptFaultFingerprint,
  reportForClosedLeg,
  type DeployScriptFaultPayload,
  type FaultedRun,
} from "./script-fault-report";

// From a leg's transcript — the lines the CLI printed — to the report rows it
// files. The reports table's upsert is stood in for by a map keyed exactly as
// the engine keys a row: the kind's fingerprint, so a repeat lands on the
// first one's row and raises its count.

interface Row {
  count: number;
  data: DeployScriptFaultPayload;
}

function reportsTable() {
  const rows = new Map<string, Row>();
  return {
    rows,
    record(input: ReportInput): void {
      expect(input.kind).toBe(DEPLOY_SCRIPT_FAULT_KIND);
      const data = input.data as DeployScriptFaultPayload;
      const key = deployScriptFaultFingerprint(data);
      const row = rows.get(key);
      if (row === undefined) rows.set(key, { count: 1, data });
      else rows.set(key, { count: row.count + 1, data });
    },
  };
}

function run(runId: string): FaultedRun {
  return {
    runId,
    deploymentId: "dpl-site",
    compositionId: "website",
    serverId: "srv-box",
    verb: "update",
    leg: "converge",
  };
}

/** A leg that ended, its transcript being `lines`, the run then closed. */
function close(
  table: ReturnType<typeof reportsTable>,
  runId: string,
  ending: Partial<VerbEnding> & Pick<VerbEnding, "lines">,
): void {
  const failure = verbFailure({
    verb: "converge",
    exitCode: 1,
    signalCode: null,
    ...ending,
  });
  const report = reportForClosedLeg(run(runId), failure);
  if (report !== null) table.record(report);
}

// What the CLI's `sshFailed` prints for a converge script that exited non-zero
// after a good connect (drun-1796476448-mvc49e's shape).
const commandFailed = [
  'Converging "website" on box (203.0.113.7)',
  "[=] run user svc-website exists",
  "find: failed to restore initial working directory: Permission denied",
  ...failureLines({
    kind: "fault",
    message:
      "converge failed on box (command-failed): Connected and authenticated, " +
      "but the remote command failed.\n(the script is left at /tmp/x.sh on the host)",
    fault: {
      step: "converge-script",
      output:
        "[=] run user svc-website exists\nfind: failed to restore initial working directory: Permission denied\n",
    },
  }),
];

describe("deploy-script-fault", () => {
  it("files exactly one report for a command-failed run, naming the run, step and output", () => {
    const table = reportsTable();
    close(table, "drun-1", { lines: commandFailed });
    expect(table.rows.size).toBe(1);
    const [row] = [...table.rows.values()];
    expect(row!.count).toBe(1);
    expect(row!.data.runId).toBe("drun-1");
    expect(row!.data.step).toBe("converge-script");
    expect(row!.data.output).toContain(
      "failed to restore initial working directory",
    );
    expect(row!.data.message).toStartWith(
      "converge failed on box (command-failed)",
    );
  });

  it("dedupes a repeat of the same failing step onto one row", () => {
    const table = reportsTable();
    close(table, "drun-1", { lines: commandFailed });
    close(table, "drun-2", { lines: commandFailed });
    expect(table.rows.size).toBe(1);
    const [row] = [...table.rows.values()];
    expect(row!.count).toBe(2);
    // The upsert refreshes the payload: the latest run is the one named.
    expect(row!.data.runId).toBe("drun-2");
  });

  it("files none for a refusal (the user acts)", () => {
    const table = reportsTable();
    close(table, "drun-1", {
      lines: [
        ...refusalLines(
          'server "box" has never been verified — run "Verify connection" on it first.',
          null,
        ),
      ],
    });
    close(table, "drun-2", {
      lines: refusalLines("no Cloudflare account is connected", {
        kind: "account",
        accountId: "cloudflare",
      }),
    });
    expect(table.rows.size).toBe(0);
  });

  it("files none for a killed leg", () => {
    const table = reportsTable();
    close(table, "drun-1", {
      lines: ["[=] layout"],
      signalCode: "TERM",
      exitCode: 143,
    });
    close(table, "drun-2", {
      lines: ["[=] layout"],
      exitCode: HARD_KILL_EXIT_CODE,
    });
    expect(table.rows.size).toBe(0);
  });

  it("files one for a CLI that exited without declaring why (a crash)", () => {
    const table = reportsTable();
    close(table, "drun-1", {
      lines: ["TypeError: undefined is not an object", "    at converge.ts:12"],
    });
    expect([...table.rows.values()].map((r) => r.data.step)).toEqual([
      "converge:unexpected-exit",
    ]);
  });
});
