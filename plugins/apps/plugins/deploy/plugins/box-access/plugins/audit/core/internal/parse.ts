import { z } from "zod";
import {
  INSPECT_ACCOUNT,
  INSPECT_JOURNAL_ID,
} from "@plugins/apps/plugins/deploy/plugins/box-access/core";
import {
  AUDIT_COMMAND_TEXT_MAX,
  AUDIT_ENTRY_LIMIT,
  type AuditCommand,
  type AuditOutcome,
} from "./audit";

/** The journal fields a read asks for (`--output-fields`); journalctl adds its own `__` fields. */
const AUDIT_FIELDS = [
  "INSPECT_PHASE",
  "INSPECT_CONVERSATION",
  "INSPECT_COMMAND_SHA256",
  "INSPECT_COMMAND_B64",
  "INSPECT_EXIT",
  "INSPECT_DURATION_MS",
  "INSPECT_STDOUT_BYTES",
  "_SYSTEMD_SESSION",
  // Set by journald from the sender's credentials: the one field no writer
  // chooses. Any account can write `SYSLOG_IDENTIFIER=equin-inspect`.
  "_UID",
] as const;

/** The first line of a read: the inspect account's uid, so entries another account wrote can be told apart. */
const UID_LINE = "@@equin-inspect-uid ";

/**
 * The command the box runs to read its audit back: the inspect account's uid
 * (it runs as that account), then the newest {@link AUDIT_ENTRY_LIMIT}
 * entries of `equin-inspect`, newest first, one JSON object per line.
 * Without `--all`, journalctl writes a field over 4096 bytes as `null`, which
 * keeps a read bounded (1000 entries of at most a few KB each).
 */
export const AUDIT_JOURNAL_COMMAND = `printf '${UID_LINE}%s\\n' "$(id -u)"; journalctl -t ${INSPECT_JOURNAL_ID} -o json --no-pager -r -n ${AUDIT_ENTRY_LIMIT} --output-fields=${AUDIT_FIELDS.join(",")}`;

/**
 * A journal field as journalctl's JSON writes it: a string; an array of byte
 * values when it is not valid UTF-8; `null` when it is over 4096 bytes (no
 * `--all`); an array of these when the entry holds the field more than once.
 */
const Scalar = z.union([z.string(), z.array(z.number().int()), z.null()]);
const FieldValue = z.union([Scalar, z.array(Scalar)]);

const EntrySchema = z
  .object({
    __CURSOR: z.string(),
    __REALTIME_TIMESTAMP: z.string().regex(/^\d+$/),
    _BOOT_ID: z.string().optional(),
  })
  .catchall(FieldValue);

type Entry = z.infer<typeof EntrySchema>;
type ScalarValue = z.infer<typeof Scalar>;

const TOO_LONG = Symbol("too-long");

function scalarText(v: ScalarValue): string | typeof TOO_LONG {
  if (v === null) return TOO_LONG;
  if (typeof v === "string") return v;
  return new TextDecoder().decode(Uint8Array.from(v));
}

/** A field's text; {@link TOO_LONG} when journalctl left it out for its size; null when absent. */
function field(entry: Entry, name: string): string | typeof TOO_LONG | null {
  const v = entry[name];
  if (v === undefined) return null;
  if (v === null || typeof v === "string") return scalarText(v);
  if (v.length === 0) return null;
  // An array of numbers is one non-UTF-8 value; an array of anything else is
  // a field written more than once (only the account's own `logger` could):
  // the first.
  if (typeof v[0] === "number") return scalarText(v as number[]);
  return scalarText(v[0] as ScalarValue);
}

function text(entry: Entry, name: string): string | null {
  const v = field(entry, name);
  return v === TOO_LONG ? null : v;
}

function int(entry: Entry, name: string): number | null {
  const v = text(entry, name);
  return v !== null && /^-?\d+$/.test(v) ? Number(v) : null;
}

function decodeCommand(b64: string | typeof TOO_LONG | null): string {
  if (b64 === TOO_LONG) {
    return `(over 3 KB, not shown here: ./equin box run 'journalctl -t ${INSPECT_JOURNAL_ID} -a' reads it)`;
  }
  if (b64 === null) return "(no command recorded)";
  let binary: string;
  try {
    binary = atob(b64);
  } catch (err) {
    if (err instanceof DOMException) return `(not valid base64: ${b64})`;
    throw err;
  }
  return new TextDecoder().decode(
    Uint8Array.from(binary, (c) => c.charCodeAt(0)),
  );
}

/** Cut on code points, so a surrogate pair is never split. */
function cut(full: string): { text: string; cut: boolean } {
  const points = Array.from(full);
  return points.length > AUDIT_COMMAND_TEXT_MAX
    ? { text: points.slice(0, AUDIT_COMMAND_TEXT_MAX).join(""), cut: true }
    : { text: full, cut: false };
}

export class AuditParseError extends Error {}

/**
 * The commands in one read of the box's audit ({@link AUDIT_JOURNAL_COMMAND}'s
 * output: the uid line, then journal entries newest first), newest first.
 *
 * Each start entry is a command. Its end is the end entry of the same login
 * session (one command per SSH session); when either lacks its session —
 * journald stamps a short-lived `logger`'s session only when it reads the
 * process's cgroup in time, and on the box a start had it and its end did
 * not — the NEWEST open start of the same conversation and command hash whose
 * session does not differ. An end whose start is older than the window is
 * dropped. A line that is JSON but no journal entry is skipped and counted,
 * so one odd entry never blanks the list. Throws {@link AuditParseError} when
 * the answer is not this read's at all.
 */
export function parseAuditJournal(stdout: string): {
  commands: AuditCommand[];
  entryCount: number;
  skippedEntries: number;
  oldestAtMs: number | null;
} {
  const lines = stdout.split("\n");
  const first = lines.shift() ?? "";
  if (
    !first.startsWith(UID_LINE) ||
    !/^\d+$/.test(first.slice(UID_LINE.length))
  ) {
    throw new AuditParseError(
      `the box's answer does not start with ${INSPECT_ACCOUNT}'s uid: ${first.slice(0, 200)}`,
    );
  }
  const inspectUid = first.slice(UID_LINE.length);

  const newestFirst: Entry[] = [];
  let skippedEntries = 0;
  for (const line of lines) {
    if (line.trim() === "") continue;
    let json: unknown;
    try {
      json = JSON.parse(line);
    } catch (err) {
      if (err instanceof SyntaxError) {
        throw new AuditParseError(
          `the box's journal answered a line that is not JSON: ${line.slice(0, 200)}`,
        );
      }
      throw err;
    }
    const parsed = EntrySchema.safeParse(json);
    if (parsed.success) newestFirst.push(parsed.data);
    else skippedEntries++;
  }
  // journalctl -r answers in journal order, reversed: replay it oldest first
  // so an end pairs with a start before it (never re-sorted by wall clock,
  // which can step back between the two).
  const entries = newestFirst.slice().reverse();
  const atMs = (e: Entry): number =>
    Math.floor(Number(e.__REALTIME_TIMESTAMP) / 1000);

  const commands: AuditCommand[] = [];
  const open: {
    command: AuditCommand;
    session: string | null;
    hash: string;
  }[] = [];
  const sessionKey = (e: Entry): string | null => {
    const s = text(e, "_SYSTEMD_SESSION");
    return s === null ? null : `${e._BOOT_ID ?? ""}:${s}`;
  };
  const hashKey = (e: Entry): string =>
    `${text(e, "INSPECT_CONVERSATION") ?? ""}:${text(e, "INSPECT_COMMAND_SHA256") ?? ""}`;

  for (const e of entries) {
    const phase = text(e, "INSPECT_PHASE");
    if (phase === "start") {
      const command = cut(decodeCommand(field(e, "INSPECT_COMMAND_B64")));
      const uid = text(e, "_UID");
      const entry: AuditCommand = {
        id: e.__CURSOR,
        startedAtMs: atMs(e),
        conversation: text(e, "INSPECT_CONVERSATION") ?? "unattributed",
        command: command.text,
        commandCut: command.cut,
        sha256: text(e, "INSPECT_COMMAND_SHA256") ?? "",
        writer: uid === inspectUid ? "inspect" : "other",
        writerUid: uid,
        outcome: "no-end",
        exitCode: null,
        durationMs: null,
        stdoutBytes: null,
      };
      commands.push(entry);
      open.push({ command: entry, session: sessionKey(e), hash: hashKey(e) });
    } else if (phase === "end") {
      const session = sessionKey(e);
      const hash = hashKey(e);
      let i =
        session === null ? -1 : open.findIndex((o) => o.session === session);
      if (i === -1) {
        for (let j = open.length - 1; j >= 0; j--) {
          const o = open[j]!;
          if (
            o.hash === hash &&
            (o.session === null || session === null || o.session === session)
          ) {
            i = j;
            break;
          }
        }
      }
      if (i === -1) continue;
      const start = open[i]!.command;
      open.splice(i, 1);
      const exitCode = int(e, "INSPECT_EXIT");
      start.exitCode = exitCode;
      start.durationMs = int(e, "INSPECT_DURATION_MS");
      start.stdoutBytes = int(e, "INSPECT_STDOUT_BYTES");
      start.outcome = outcomeOf(exitCode);
      // An end another account wrote marks its command too.
      if (text(e, "_UID") !== inspectUid) start.writer = "other";
    }
  }
  commands.reverse();
  const oldest = entries[0];
  return {
    commands,
    entryCount: entries.length + skippedEntries,
    skippedEntries,
    oldestAtMs: oldest === undefined ? null : atMs(oldest),
  };
}

function outcomeOf(exitCode: number | null): AuditOutcome {
  if (exitCode === null) return "failed";
  if (exitCode === 0) return "ok";
  if (exitCode === 124 || exitCode === 137) return "killed";
  return "failed";
}
