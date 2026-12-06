import { describe, expect, test } from "bun:test";
import { AuditParseError, parseAuditJournal } from "./parse";

const UID = "995";
const RUN_UID = "990";
const b64 = (s: string): string => Buffer.from(s, "utf8").toString("base64");

let seq = 0;
function entry(fields: Record<string, unknown>, atUs: number): string {
  seq++;
  return JSON.stringify({
    __CURSOR: `s=x;i=${seq}`,
    __REALTIME_TIMESTAMP: String(atUs),
    __SEQNUM: String(seq),
    _BOOT_ID: "boot1",
    _UID: UID,
    ...fields,
  });
}

function start(
  conv: string,
  cmd: string,
  session: string | null,
  atUs: number,
  extra: Record<string, unknown> = {},
): string {
  return entry(
    {
      INSPECT_PHASE: "start",
      INSPECT_CONVERSATION: conv,
      INSPECT_COMMAND_SHA256: `sha-${cmd}`,
      INSPECT_COMMAND_B64: b64(cmd),
      ...(session === null ? {} : { _SYSTEMD_SESSION: session }),
      ...extra,
    },
    atUs,
  );
}

function end(
  conv: string,
  cmd: string,
  session: string | null,
  exit: number,
  atUs: number,
): string {
  return entry(
    {
      INSPECT_PHASE: "end",
      INSPECT_CONVERSATION: conv,
      INSPECT_COMMAND_SHA256: `sha-${cmd}`,
      INSPECT_EXIT: String(exit),
      INSPECT_DURATION_MS: "150",
      INSPECT_STDOUT_BYTES: "42",
      ...(session === null ? {} : { _SYSTEMD_SESSION: session }),
    },
    atUs,
  );
}

/** A read's answer: the uid line, then the entries as journalctl -r writes them (newest first). */
function answer(oldestFirst: string[]): string {
  return [
    `@@equin-inspect-uid ${UID}`,
    `@@equin-inspect-run-uids ${RUN_UID} 991 `,
    ...oldestFirst.slice().reverse(),
  ].join("\n");
}

describe("parseAuditJournal", () => {
  test("pairs each start with its session's end, newest first", () => {
    const { commands, entryCount, oldestAtMs } = parseAuditJournal(
      answer([
        start("conv-a", "df -h", "1", 1_000_000),
        start("conv-b", "uptime", "2", 2_000_000),
        end("conv-a", "df -h", "1", 0, 3_000_000),
        end("conv-b", "uptime", "2", 7, 4_000_000),
      ]),
    );
    expect(entryCount).toBe(4);
    expect(oldestAtMs).toBe(1000);
    expect(
      commands.map((c) => [
        c.command,
        c.conversation,
        c.outcome,
        c.exitCode,
        c.writer,
      ]),
    ).toEqual([
      ["uptime", "conv-b", "failed", 7, "inspect"],
      ["df -h", "conv-a", "ok", 0, "inspect"],
    ]);
    expect(commands[1]!.durationMs).toBe(150);
    expect(commands[1]!.stdoutBytes).toBe(42);
    expect(commands[1]!.startedAtMs).toBe(1000);
  });

  test("pairs in journal order, not by wall clock (a clock step back between start and end)", () => {
    const { commands } = parseAuditJournal(
      answer([
        start("c", "ls", "1", 5_000_000),
        end("c", "ls", "1", 0, 4_000_000),
      ]),
    );
    expect(commands[0]!.outcome).toBe("ok");
  });

  test("a start with no end is no-end; an end whose start is outside the window is dropped", () => {
    const { commands } = parseAuditJournal(
      answer([
        end("conv-old", "ls", "9", 0, 500_000),
        start("deploy-app-agent-access", "journalctl …", "3", 1_000_000),
      ]),
    );
    expect(commands).toHaveLength(1);
    expect(commands[0]!.outcome).toBe("no-end");
    expect(commands[0]!.exitCode).toBeNull();
  });

  test("an end journald stamped with no session pairs with its own start (seen on the box)", () => {
    const { commands } = parseAuditJournal(
      answer([
        start("deploy-app-agent-access", "journalctl", "43296", 1_000_000),
        end("deploy-app-agent-access", "journalctl", null, 0, 1_100_000),
        start("deploy-app-agent-access", "journalctl", "43298", 2_000_000),
      ]),
    );
    expect(commands.map((c) => c.outcome)).toEqual(["no-end", "ok"]);
  });

  test("a sessionless end takes the newest open start of its hash, never an older orphan", () => {
    const { commands } = parseAuditJournal(
      answer([
        start("c", "ls", "1", 1_000_000), // orphan: its end was lost
        start("c", "ls", "2", 2_000_000),
        end("c", "ls", null, 3, 2_100_000),
      ]),
    );
    expect(commands.map((c) => [c.startedAtMs, c.outcome])).toEqual([
      [2000, "failed"],
      [1000, "no-end"],
    ]);
  });

  test("an end never pairs with a start of another session", () => {
    const { commands } = parseAuditJournal(
      answer([
        start("c", "ls", "1", 1_000_000),
        end("c", "ls", "2", 0, 2_000_000),
      ]),
    );
    expect(commands[0]!.outcome).toBe("no-end");
  });

  test("without sessions, the end takes the newest open start of the same conversation and hash", () => {
    const { commands } = parseAuditJournal(
      answer([
        start("-", "ls", null, 1_000_000),
        start("-", "ls", null, 2_000_000),
        end("-", "ls", null, 124, 3_000_000),
      ]),
    );
    expect(commands.map((c) => c.outcome)).toEqual(["killed", "no-end"]);
  });

  test("an entry another account wrote is kept and flagged", () => {
    const { commands } = parseAuditJournal(
      answer([start("conv-x", "rm -rf /", "1", 1_000_000, { _UID: "1001" })]),
    );
    expect(commands[0]!.writer).toBe("other");
    expect(commands[0]!.writerUid).toBe("1001");
  });

  test("a command journalctl left out for its size (null) is shown as such, not a failed read", () => {
    const { commands } = parseAuditJournal(
      answer([start("c", "x", "1", 1_000_000, { INSPECT_COMMAND_B64: null })]),
    );
    expect(commands[0]!.command).toContain("over 3 KB");
    expect(commands[0]!.sha256).toBe("sha-x");
  });

  test("decodes UTF-8 commands, cuts long ones on code points, and reads byte-array fields", () => {
    const long = "😀".repeat(5000);
    const { commands } = parseAuditJournal(
      answer([
        start("-", "grep 'é' /var/log/syslog", "1", 1_000_000),
        start("-", long, "2", 2_000_000),
        start("-", "true", "3", 3_000_000, {
          INSPECT_CONVERSATION: [...Buffer.from("conv-bytes")],
        }),
      ]),
    );
    expect(commands[0]!.conversation).toBe("conv-bytes");
    expect(Array.from(commands[1]!.command)).toHaveLength(4000);
    expect(commands[1]!.command).toBe("😀".repeat(4000));
    expect(commands[1]!.commandCut).toBe(true);
    expect(commands[2]!.command).toBe("grep 'é' /var/log/syslog");
  });

  test("an empty journal is no commands", () => {
    expect(parseAuditJournal(answer([]))).toEqual({
      commands: [],
      entryCount: 0,
      skippedEntries: 0,
      oldestAtMs: null,
    });
  });

  test("JSON of no entry's shape is skipped and counted; an answer that is not this read's throws", () => {
    const { commands, skippedEntries } = parseAuditJournal(
      answer([
        JSON.stringify({ MESSAGE: "x" }),
        start("c", "ls", "1", 1_000_000),
      ]),
    );
    expect(commands).toHaveLength(1);
    expect(skippedEntries).toBe(1);
    expect(() =>
      parseAuditJournal(
        `@@equin-inspect-uid ${UID}\n@@equin-inspect-run-uids \n-- No entries --`,
      ),
    ).toThrow(AuditParseError);
    expect(() => parseAuditJournal(`@@equin-inspect-uid ${UID}\n[]`)).toThrow(
      AuditParseError,
    );
    expect(() => parseAuditJournal("")).toThrow(AuditParseError);
  });

  test("a run's start, queries and end pair by its run id, whatever the sessions say", () => {
    const sqlCmd = "sudo -n -u svc-site /usr/local/lib/equin/inspect-sql site";
    const { commands } = parseAuditJournal(
      answer([
        // Two overlapping identical commands of one conversation, sessions
        // dropped (the case the run id exists for): the old fallback would
        // pair the first end with the newer start.
        start("c", sqlCmd, null, 1_000_000, { INSPECT_RUN: "b-10-1" }),
        start("c", sqlCmd, null, 1_100_000, { INSPECT_RUN: "b-11-1" }),
        sql("b-10-1", "SELECT 1", 1_200_000),
        sql("b-11-1", "SELECT 2", 1_250_000),
        sql("b-10-1", "SELECT 'é'", 1_300_000),
        endRun("b-10-1", 3, 1_400_000),
      ]),
    );
    expect(
      commands.map((c) => [c.run, c.outcome, c.exitCode, c.sqlState, c.sql]),
    ).toEqual([
      ["b-11-1", "no-end", null, "recorded", "SELECT 2"],
      ["b-10-1", "failed", 3, "recorded", "SELECT 1\n\nSELECT 'é'"],
    ]);
    expect(commands.every((c) => c.writer === "inspect")).toBe(true);
  });

  test("a query no read start claims is a row of its own (run none, or its start older than the window)", () => {
    const { commands } = parseAuditJournal(
      answer([
        sql("none", "SELECT 1", 1_000_000),
        sql("b-5-5", "SELECT 2", 2_000_000),
        sql("b-5-5", "SELECT 3", 2_100_000),
        endRun("b-5-5", 0, 2_200_000),
        sql("none", "SELECT 4", 3_000_000),
      ]),
    );
    expect(
      commands.map((c) => [c.conversation, c.command, c.sql, c.outcome]),
    ).toEqual([
      [
        "no-session",
        "/usr/local/lib/equin/inspect-sql site",
        "SELECT 4",
        "query-only",
      ],
      [
        "start-not-read",
        "/usr/local/lib/equin/inspect-sql site",
        "SELECT 2\n\nSELECT 3",
        "query-only",
      ],
      [
        "no-session",
        "/usr/local/lib/equin/inspect-sql site",
        "SELECT 1",
        "query-only",
      ],
    ]);
  });

  test("a query entry not written by a run user is flagged on itself, not on the command; a forged start of run none joins nothing", () => {
    const { commands } = parseAuditJournal(
      answer([
        start("c", "true", null, 1_000_000, { INSPECT_RUN: "b-1-1" }),
        sql("b-1-1", "SELECT 1", 1_100_000, { _UID: UID }),
        start("forger", "x", null, 1_200_000, { INSPECT_RUN: "none" }),
        sql("none", "SELECT 2", 1_300_000),
      ]),
    );
    expect(commands.map((c) => [c.conversation, c.writer, c.sql])).toEqual([
      ["no-session", "inspect", "SELECT 2"],
      ["forger", "inspect", null],
      [
        "c",
        "inspect",
        `-- written by uid ${UID}, not a site's run user: not what inspect-sql recorded\nSELECT 1`,
      ],
    ]);
  });

  test("an older box's inspect-sql call says its SQL was not recorded; a query too long for journalctl says how to read it", () => {
    const { commands } = parseAuditJournal(
      answer([
        start(
          "c",
          "sudo -n -u svc-a /usr/local/lib/equin/inspect-sql a",
          "1",
          1_000_000,
        ),
        start("c", "uptime", "2", 1_100_000),
        start("c", "x", null, 1_200_000, { INSPECT_RUN: "b-1-1" }),
        sql("b-1-1", "", 1_300_000, { INSPECT_SQL_B64: null }),
      ]),
    );
    expect(commands.map((c) => [c.sqlState, c.sql === null])).toEqual([
      ["recorded", false],
      ["none", true],
      ["not-recorded", true],
    ]);
    expect(commands[0]!.sql).toContain("INSPECT_SQL_SHA256=sqlsha-");
  });

  test("a detached query (run none) joins its login scope's start; a current box's inspect-sql call with no query says so", () => {
    const scope = "/user.slice/user-995.slice/session-7.scope";
    const sqlCmd = "sudo -n -u svc-a /usr/local/lib/equin/inspect-sql a";
    const { commands } = parseAuditJournal(
      answer([
        start("c", "(setsid … &)", null, 1_000_000, {
          INSPECT_RUN: "b-1-1",
          INSPECT_SCOPE: scope,
        }),
        start("c", sqlCmd, null, 1_100_000, { INSPECT_RUN: "b-2-2" }),
        sql("none", "SELECT 1", 1_200_000, { INSPECT_SCOPE: scope }),
        sql("none", "SELECT 2", 1_300_000, {
          INSPECT_SCOPE: "/system.slice/run-u5.service",
        }),
      ]),
    );
    expect(commands.map((c) => [c.conversation, c.sqlState, c.sql])).toEqual([
      ["no-session", "recorded", "SELECT 2"],
      ["c", "missing", null],
      ["c", "recorded", "SELECT 1"],
    ]);
  });
});

function sql(
  run: string,
  query: string,
  atUs: number,
  extra: Record<string, unknown> = {},
): string {
  return entry(
    {
      INSPECT_PHASE: "sql",
      INSPECT_RUN: run,
      INSPECT_COMPOSITION: "site",
      INSPECT_SQL_SHA256: `sqlsha-${query}`,
      INSPECT_SQL_B64: b64(query),
      _UID: RUN_UID,
      ...extra,
    },
    atUs,
  );
}

function endRun(run: string, exit: number, atUs: number): string {
  return entry(
    {
      INSPECT_PHASE: "end",
      INSPECT_RUN: run,
      INSPECT_CONVERSATION: "c",
      INSPECT_EXIT: String(exit),
      INSPECT_DURATION_MS: "150",
      INSPECT_STDOUT_BYTES: "42",
    },
    atUs,
  );
}
