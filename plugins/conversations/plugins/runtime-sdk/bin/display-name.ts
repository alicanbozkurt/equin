import { spawn } from "node:child_process";
import type { DisplayNameUnset } from "../core";

// The read-back of an agent's Activity Monitor name. The named launcher
// (`machine/internal/named-launcher.ts`, the helper's `--exec-named` mode)
// sets the process's LaunchServices display name through private macOS calls
// and then becomes claude; when that fails it can only print a line on
// stderr (agent.log), which nothing reads. So the agent asks the registry
// itself, once claude is up, what the pid is registered as — one check for
// both ways it goes wrong: the call failed, or it "succeeded" and the name
// did not stick. Measured 2026-11-25: two `lsappinfo` runs, ~20 ms wall in
// all, run off the start path (after `ready`, never awaited by it).

/** One `lsappinfo` run: its exit code and output. */
export type LsAppInfo = (
  args: readonly string[],
) => Promise<{ code: number | null; stdout: string; stderr: string }>;

/** Runs the real `lsappinfo` at `bin`. Rejects only if it cannot be spawned. */
export function lsAppInfoAt(bin: string): LsAppInfo {
  return (args) =>
    new Promise((resolve, reject) => {
      const child = spawn(bin, args, { stdio: ["ignore", "pipe", "pipe"] });
      let stdout = "";
      let stderr = "";
      child.stdout.setEncoding("utf8").on("data", (d: string) => {
        stdout += d;
      });
      child.stderr.setEncoding("utf8").on("data", (d: string) => {
        stderr += d;
      });
      child.on("error", reject);
      child.on("close", (code) => resolve({ code, stdout, stderr }));
    });
}

// `info -only name` prints the name in one of two shapes, by macOS version:
// - up to macOS 26: a `"LSDisplayName"="<name>"` line;
// - macOS 27 (seen on 27.2.1): the record's header, `"<name>" ASN:0x…: ` (its
//   other keys `[ NULL ]`), the name `[ NULL ]` when the pid has none.
// Output in neither shape is `unreadable`, never `unnamed`: the macOS 27
// header read as "no LSDisplayName line" reported every named agent as
// unnamed (report-1796299086-cl809s).
const LEGACY_PREFIX = '"LSDisplayName"="';
const HEADER = /^"(.*)" ASN:\S*:\s*$/;
const UNNAMED_HEADER = /^\[ NULL \]\s+ASN:\S*:\s*$/;

/** What `info -only name` printed: the pid's display name, none, or a shape this parser does not know. */
export type ParsedDisplayName =
  | { kind: "named"; name: string }
  | { kind: "unnamed" }
  | { kind: "unknown-format" };

export function parseDisplayName(info: string): ParsedDisplayName {
  const lines = info.split("\n").map((l) => l.trim());
  const legacy = lines.find((l) => l.startsWith(LEGACY_PREFIX));
  if (legacy !== undefined && legacy.endsWith('"')) {
    return { kind: "named", name: legacy.slice(LEGACY_PREFIX.length, -1) };
  }
  const first = lines[0] ?? "";
  if (first === "") return { kind: "unnamed" };
  const header = HEADER.exec(first);
  if (header) return { kind: "named", name: header[1]! };
  if (UNNAMED_HEADER.test(first)) return { kind: "unnamed" };
  return { kind: "unknown-format" };
}

/**
 * What `pid` is registered as, against the name it should carry: null when it
 * carries `expected`, else why not (the `display_name_unset` line's body).
 * `lsappinfo` prints the name raw (a `"` in it is not escaped), so the value is
 * everything between the prefix and the line's last quote.
 */
export async function checkDisplayName(opts: {
  pid: number;
  expected: string;
  lsappinfo: LsAppInfo | null;
}): Promise<Omit<DisplayNameUnset, "event"> | null> {
  const { pid, expected } = opts;
  const unreadable = (detail: string) => ({
    cause: "unreadable" as const,
    expected,
    registered: null,
    detail,
  });
  if (opts.lsappinfo === null) {
    return unreadable("lsappinfo is not in /usr/bin on this machine");
  }
  const run = async (args: readonly string[]) => {
    const out = await opts.lsappinfo!(args);
    if (out.code !== 0) {
      throw new Error(
        `lsappinfo ${args.join(" ")} exited ${String(out.code)}: ${out.stderr.trim() || "(no output)"}`,
      );
    }
    return out.stdout.trim();
  };
  let asn: string;
  let info: string;
  try {
    asn = await run(["find", `pid=${String(pid)}`]);
    if (asn === "") {
      return {
        cause: "unregistered",
        expected,
        registered: null,
        detail: null,
      };
    }
    info = await run(["info", "-only", "name", asn]);
  } catch (err) {
    return unreadable(err instanceof Error ? err.message : String(err));
  }
  const parsed = parseDisplayName(info);
  if (parsed.kind === "unknown-format") {
    return unreadable(
      `lsappinfo info -only name printed a shape this check does not know: ${JSON.stringify(info.split("\n")[0] ?? "")}`,
    );
  }
  if (parsed.kind === "unnamed") {
    return { cause: "unnamed", expected, registered: null, detail: null };
  }
  const registered = parsed.name;
  if (registered === expected) return null;
  return { cause: "other-name", expected, registered, detail: null };
}
