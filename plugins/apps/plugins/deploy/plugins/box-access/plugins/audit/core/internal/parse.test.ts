import { describe, expect, test } from "bun:test";
import { AuditParseError, parseAuditJournal } from "./parse";

const UID = "995";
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
  return [`@@equin-inspect-uid ${UID}`, ...oldestFirst.slice().reverse()].join(
    "\n",
  );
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
      parseAuditJournal(`@@equin-inspect-uid ${UID}\n-- No entries --`),
    ).toThrow(AuditParseError);
    expect(() => parseAuditJournal("")).toThrow(AuditParseError);
  });
});
