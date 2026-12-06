import { z } from "zod";
import {
  INSPECT_ACCOUNT,
  INSPECT_JOURNAL_ID,
  INSPECT_SQL_PATH,
} from "@plugins/apps/plugins/deploy/plugins/box-access/core";
import { RUN_USER_PREFIX } from "@plugins/apps/plugins/deploy/plugins/deployments/core";
import {
  AUDIT_COMMAND_TEXT_MAX,
  AUDIT_ENTRY_LIMIT,
  AUDIT_NO_SESSION,
  AUDIT_START_UNREAD,
  type AuditCommand,
  type AuditOutcome,
} from "./audit";

/** The journal fields a read asks for (`--output-fields`); journalctl adds its own `__` fields. */
const AUDIT_FIELDS = [
  "INSPECT_PHASE",
  "INSPECT_RUN",
  "INSPECT_SCOPE",
  "INSPECT_CONVERSATION",
  "INSPECT_COMMAND_SHA256",
  "INSPECT_COMMAND_B64",
  "INSPECT_EXIT",
  "INSPECT_DURATION_MS",
  "INSPECT_STDOUT_BYTES",
  "INSPECT_COMPOSITION",
  "INSPECT_SQL_SHA256",
  "INSPECT_SQL_B64",
  "_SYSTEMD_SESSION",
  // Set by journald from the sender's credentials: the one field no writer
  // chooses. Any account can write `SYSLOG_IDENTIFIER=equin-inspect`.
  "_UID",
] as const;

/** The first line of a read: the inspect account's uid, so entries another account wrote can be told apart. */
const UID_LINE = "@@equin-inspect-uid ";

/** The second line: the uids of the box's run users, the only writers of a query entry (`inspect-sql` runs as one). */
const RUN_UIDS_LINE = "@@equin-inspect-run-uids ";

/**
 * The command the box runs to read its audit back: the inspect account's uid
 * (it runs as that account), the run users' uids, then the newest {@link AUDIT_ENTRY_LIMIT}
 * entries of `equin-inspect`, newest first, one JSON object per line.
 * Without `--all`, journalctl writes a field over 4096 bytes as `null`, which
 * keeps a read bounded (1000 entries of at most a few KB each).
 */
export const AUDIT_JOURNAL_COMMAND = `printf '${UID_LINE}%s\\n' "$(id -u)"; printf '${RUN_UIDS_LINE}%s\\n' "$(getent passwd | awk -F: 'index($1, "${RUN_USER_PREFIX}") == 1 { printf "%s ", $3 }')"; journalctl -t ${INSPECT_JOURNAL_ID} -o json --no-pager -r -n ${AUDIT_ENTRY_LIMIT} --output-fields=${AUDIT_FIELDS.join(",")}`;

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

function decodeB64(
  b64: string | typeof TOO_LONG | null,
  what: "command" | "query",
  match: string | null,
): string {
  if (b64 === TOO_LONG) {
    return `(over 3 KB, not shown here: ./equin box run 'journalctl -t ${INSPECT_JOURNAL_ID} -a${match === null ? "" : ` ${match}`}' reads it)`;
  }
  if (b64 === null) return `(no ${what} recorded)`;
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

/** A uid line of a read's header: its prefix, then what follows. */
function headerLine(
  line: string | undefined,
  prefix: string,
  what: string,
): string {
  if (line === undefined || !line.startsWith(prefix)) {
    throw new AuditParseError(
      `the box's answer does not start with ${what}: ${(line ?? "").slice(0, 200)}`,
    );
  }
  return line.slice(prefix.length);
}

/** Where a command's SQL stands while the read replays its entries. */
interface Open {
  command: AuditCommand;
  session: string | null;
  hash: string;
  queries: string[];
}

/**
 * The commands in one read of the box's audit ({@link AUDIT_JOURNAL_COMMAND}'s
 * output: the two uid lines, then journal entries newest first), newest first.
 *
 * Each start entry is a command. Every entry of a session carries its run id
 * (`INSPECT_RUN`): an end and each query (`sql`) entry join the start of
 * their run. A query of run `none` (a process the command detached, which
 * lost its ancestry) joins the start of its login scope (`INSPECT_SCOPE`,
 * `…/session-<n>.scope`, which it cannot leave). A query nothing claims is a
 * row of its own: {@link AUDIT_START_UNREAD} when its run or scope names a
 * session older than the window, else {@link AUDIT_NO_SESSION}. Entries from a box whose scripts predate the run
 * id carry none and pair as they used to: by login session, then — journald
 * sometimes drops a short-lived `logger`'s session — the NEWEST open run-less
 * start of the same conversation and command hash whose session does not
 * differ. An end whose start is older than the window is dropped. A line
 * that is JSON but no journal entry is skipped and counted, so one odd entry
 * never blanks the list. Throws {@link AuditParseError} when the answer is
 * not this read's at all.
 */
export function parseAuditJournal(stdout: string): {
  commands: AuditCommand[];
  entryCount: number;
  skippedEntries: number;
  oldestAtMs: number | null;
} {
  const lines = stdout.split("\n");
  const inspectUid = headerLine(
    lines.shift(),
    UID_LINE,
    `${INSPECT_ACCOUNT}'s uid`,
  );
  if (!/^\d+$/.test(inspectUid)) {
    throw new AuditParseError(
      `the box answered an odd ${INSPECT_ACCOUNT} uid: ${inspectUid.slice(0, 200)}`,
    );
  }
  const runUids = new Set(
    headerLine(lines.shift(), RUN_UIDS_LINE, "the run users' uids")
      .split(" ")
      .filter((u) => u !== ""),
  );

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
  const all: Open[] = [];
  /** Starts by run id: a run's entries all join its start. */
  const byRun = new Map<string, Open>();
  /** Starts by login scope (boot and cgroup): a detached query's way back to its session. */
  const byScope = new Map<string, Open>();
  /** A login session's scope on this boot, or null (none recorded, or not a login's). */
  const scopeKey = (e: Entry): string | null => {
    const s = text(e, "INSPECT_SCOPE");
    return s === null || !/\/session-[^/]+\.scope$/.test(s)
      ? null
      : `${e._BOOT_ID ?? ""}:${s}`;
  };
  /** Run-less starts (an older box's) whose end has not come yet. */
  const legacyOpen: Open[] = [];
  const sessionKey = (e: Entry): string | null => {
    const s = text(e, "_SYSTEMD_SESSION");
    return s === null ? null : `${e._BOOT_ID ?? ""}:${s}`;
  };
  const hashKey = (e: Entry): string =>
    `${text(e, "INSPECT_CONVERSATION") ?? ""}:${text(e, "INSPECT_COMMAND_SHA256") ?? ""}`;
  /** A run id, or null when the entry carries none (an older box's). */
  const runOf = (e: Entry): string | null => {
    const r = text(e, "INSPECT_RUN");
    return r === null || r === "" ? null : r;
  };
  /** `none` is inspect-sql's word for no session: it joins nothing. */
  const joinable = (run: string | null): run is string =>
    run !== null && run !== "none";

  for (const e of entries) {
    const phase = text(e, "INSPECT_PHASE");
    const run = runOf(e);
    if (phase === "start") {
      const command = cut(
        decodeB64(
          field(e, "INSPECT_COMMAND_B64"),
          "command",
          run === null ? null : `INSPECT_RUN=${run}`,
        ),
      );
      const uid = text(e, "_UID");
      const entry: AuditCommand = {
        id: e.__CURSOR,
        startedAtMs: atMs(e),
        run,
        conversation: text(e, "INSPECT_CONVERSATION") ?? "unattributed",
        command: command.text,
        commandCut: command.cut,
        sha256: text(e, "INSPECT_COMMAND_SHA256") ?? "",
        // A run-less start is an older box's, whose inspect-sql recorded no query.
        sqlState:
          run === null && command.text.includes(INSPECT_SQL_PATH)
            ? "not-recorded"
            : "none",
        sql: null,
        sqlCut: false,
        writer: uid === inspectUid ? "inspect" : "other",
        writerUid: uid,
        outcome: "no-end",
        exitCode: null,
        durationMs: null,
        stdoutBytes: null,
      };
      commands.push(entry);
      const open: Open = {
        command: entry,
        session: sessionKey(e),
        hash: hashKey(e),
        queries: [],
      };
      all.push(open);
      // A second start claiming a run already read is no inspect-shell's
      // (each run is one process): it stays a row, its run joins nothing.
      if (run === null) legacyOpen.push(open);
      else if (joinable(run) && !byRun.has(run)) byRun.set(run, open);
      const scope = scopeKey(e);
      if (scope !== null && !byScope.has(scope)) byScope.set(scope, open);
    } else if (phase === "end") {
      const start = run === null ? takeLegacy(e) : byRun.get(run);
      // A query-only row (a start older than the window) has no command to end.
      if (start === undefined || start.command.outcome !== "no-end") continue;
      const exitCode = int(e, "INSPECT_EXIT");
      const c = start.command;
      c.exitCode = exitCode;
      c.durationMs = int(e, "INSPECT_DURATION_MS");
      c.stdoutBytes = int(e, "INSPECT_STDOUT_BYTES");
      c.outcome = outcomeOf(exitCode);
      // An end another account wrote marks its command too.
      if (text(e, "_UID") !== inspectUid) c.writer = "other";
    } else if (phase === "sql") {
      const sqlSha = text(e, "INSPECT_SQL_SHA256");
      const query = decodeB64(
        field(e, "INSPECT_SQL_B64"),
        "query",
        sqlSha === null ? null : `INSPECT_SQL_SHA256=${sqlSha}`,
      );
      // inspect-sql runs as a site's run user: an entry any other account
      // wrote (the inspect account's own logger included) is flagged.
      const uid = text(e, "_UID");
      const byRunUser = uid !== null && runUids.has(uid);
      const scope = scopeKey(e);
      let owner = joinable(run)
        ? byRun.get(run)
        : scope === null
          ? undefined
          : byScope.get(scope);
      if (owner === undefined) {
        const composition = text(e, "INSPECT_COMPOSITION");
        const row: AuditCommand = {
          id: e.__CURSOR,
          startedAtMs: atMs(e),
          run,
          conversation:
            joinable(run) || scope !== null
              ? AUDIT_START_UNREAD
              : AUDIT_NO_SESSION,
          command: `${INSPECT_SQL_PATH} ${composition ?? "?"}`,
          commandCut: false,
          sha256: "",
          sqlState: "recorded",
          sql: null,
          sqlCut: false,
          writer: byRunUser ? "inspect" : "other",
          writerUid: uid,
          outcome: "query-only",
          exitCode: null,
          durationMs: null,
          stdoutBytes: null,
        };
        commands.push(row);
        owner = { command: row, session: null, hash: "", queries: [] };
        all.push(owner);
        // Its run's (or scope's) later queries join this row.
        if (joinable(run)) byRun.set(run, owner);
        else if (scope !== null) byScope.set(scope, owner);
      }
      owner.command.sqlState = "recorded";
      // A forged query is flagged on itself, never on the real command it
      // joined (anyone reading the journal sees run ids).
      owner.queries.push(
        byRunUser
          ? query
          : `-- written by uid ${uid ?? "unknown"}, not a site's run user: not what inspect-sql recorded\n${query}`,
      );
    }
  }
  for (const o of all) {
    if (o.queries.length === 0) {
      if (
        o.command.run !== null &&
        o.command.command.includes(INSPECT_SQL_PATH)
      ) {
        o.command.sqlState = "missing";
      }
      continue;
    }
    const sql = cut(o.queries.join("\n\n"));
    o.command.sql = sql.text;
    o.command.sqlCut = sql.cut;
  }
  commands.reverse();
  const oldest = entries[0];
  return {
    commands,
    entryCount: entries.length + skippedEntries,
    skippedEntries,
    oldestAtMs: oldest === undefined ? null : atMs(oldest),
  };

  /** The run-less start an older box's run-less end closes (see above), taken off the open list. */
  function takeLegacy(e: Entry): Open | undefined {
    const session = sessionKey(e);
    const hash = hashKey(e);
    let i =
      session === null
        ? -1
        : legacyOpen.findIndex((o) => o.session === session);
    if (i === -1) {
      for (let j = legacyOpen.length - 1; j >= 0; j--) {
        const o = legacyOpen[j]!;
        if (
          o.hash === hash &&
          (o.session === null || session === null || o.session === session)
        ) {
          i = j;
          break;
        }
      }
    }
    if (i === -1) return undefined;
    return legacyOpen.splice(i, 1)[0];
  }
}

function outcomeOf(exitCode: number | null): AuditOutcome {
  if (exitCode === null) return "failed";
  if (exitCode === 0) return "ok";
  if (exitCode === 124 || exitCode === 137) return "killed";
  return "failed";
}
