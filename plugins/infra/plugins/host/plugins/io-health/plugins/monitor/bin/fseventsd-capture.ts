// Why fseventsd is busy, captured while it is: when fseventsd's CPU or the
// FSEvents id rate stays over its io-health rule's bar, one tick records where
// file events land (an FSEvents stream on `/`, no root) and, as root, what
// fseventsd itself does (`sample`, `footprint`) and who writes (`fs_usage`).
// io-health attaches the newest one to its `daemon-cpu:fseventsd` and
// `fsevents-flood` findings, so the report names the cause.
//
// Why: three fseventsd incidents (2026-11-08, 11-09/10, 11-30) were each
// diagnosed by hand — a hand-compiled per-path counter, a root `sample` asked
// of the user — while the report held only CPU numbers.
import { gzipSync } from "node:zlib";
import {
  closeSync,
  fstatSync,
  openSync,
  readSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import type {
  FseventsdCapture,
  FseventsdCaptureTrigger,
} from "@plugins/infra/plugins/host/plugins/io-health/core";
import { countFsEvents } from "./native";
import { COMMAND_ENV } from "./run";

/**
 * io-health's HOLD bars (a finding, once raised, holds down to them), spelled
 * here (no runtime import) and held to them by the type: every tick a finding
 * holds on can be hot, so every hour it holds has a capture.
 */
export const CAPTURE_TRIGGER: FseventsdCaptureTrigger = {
  cpuPct: 25,
  idsPerS: 10_000,
  hotTicks: 3,
};
/** One capture per half hour while fseventsd stays hot: every hour a finding holds (and is re-filed) has one. */
export const CAPTURE_COOLDOWN_S = 1800;
/** The FSEvents stream's length: one tick interval (launchd skips the firing it overlaps). */
export const STREAM_S = 30;
/** `sample` and `fs_usage` run this long, inside the stream's window. */
export const ROOT_TOOL_S = 5;
const TOP_DIRS = 12;
const TOP_TREES = 8;
const TREE_DEPTH = 5;
const TOP_FRAMES = 8;
const TOP_WRITERS = 10;
/** The most of an `fs_usage` capture read and kept: a flood writes hundreds of MB in 5 s. */
const FS_USAGE_MAX_BYTES = 64 * 1024 * 1024;
/** Distinct directories (and trees) tallied; events past it count under {@link OTHER}. */
const TALLY_MAX_KEYS = 50_000;
export const OTHER = "(other: past the tally's key cap)";

/** The monitor's raw captures (stall fs_usage, fseventsd captures) are kept to this many bytes, oldest deleted first. */
export const INCIDENTS_MAX_BYTES = 512 * 1024 * 1024;

/** What the capture carries from tick to tick (inside the monitor's state file). */
export interface CaptureState {
  /** Consecutive ticks over a bar. */
  hot?: number;
  /** The previous tick's FSEvents id, under which fseventsd pid. */
  ids_prev?: { t: number; id: number; pid: number };
  /** Epoch seconds of the last capture. */
  last_at?: number;
}

/**
 * Whether this tick makes a capture due, updating `state`: its trigger in
 * words, or null. Hot = fseventsd's CPU or the FSEvents id rate since the
 * previous tick (same fseventsd pid: a relaunch restarts the counter) over
 * its bar; due after `hotTicks` hot ticks in a row, once per cooldown.
 */
export function captureDue(
  state: CaptureState,
  tick: { t: number; cpu: number; id: number; pid: number | undefined },
): string | null {
  const prev = state.ids_prev;
  const rate =
    prev !== undefined &&
    prev.pid === tick.pid &&
    tick.t > prev.t &&
    tick.id >= prev.id
      ? (tick.id - prev.id) / (tick.t - prev.t)
      : null;
  state.ids_prev =
    tick.pid === undefined
      ? undefined
      : { t: tick.t, id: tick.id, pid: tick.pid };
  const hot =
    tick.cpu >= CAPTURE_TRIGGER.cpuPct ||
    (rate !== null && rate >= CAPTURE_TRIGGER.idsPerS);
  state.hot = hot ? (state.hot ?? 0) + 1 : 0;
  if (state.hot < CAPTURE_TRIGGER.hotTicks) return null;
  if (
    state.last_at !== undefined &&
    tick.t - state.last_at < CAPTURE_COOLDOWN_S
  )
    return null;
  const ids = rate === null ? "" : `, ${Math.round(rate)} FSEvents ids/s`;
  return `fseventsd ${tick.cpu} % CPU${ids}, hot for ${state.hot} ticks`;
}

function top(m: Map<string, number>, n: number): Record<string, number> {
  return Object.fromEntries([...m].sort((a, b) => b[1] - a[1]).slice(0, n));
}

function bump(m: Map<string, number>, key: string): void {
  const k = m.has(key) || m.size < TALLY_MAX_KEYS ? key : OTHER;
  m.set(k, (m.get(k) ?? 0) + 1);
}

/** Event paths counted by parent directory and by tree (the first {@link TREE_DEPTH} components). */
export function createPathTally() {
  const dirs = new Map<string, number>();
  const trees = new Map<string, number>();
  return {
    add(path: string): void {
      const cut = path.lastIndexOf("/");
      bump(dirs, cut <= 0 ? "/" : path.slice(0, cut));
      bump(
        trees,
        `/${path.split("/").filter(Boolean).slice(0, TREE_DEPTH).join("/")}`,
      );
    },
    topDirs: () => top(dirs, TOP_DIRS),
    topTrees: () => top(trees, TOP_TREES),
  };
}

/** footprint's units are binary: its MB is a MiB, as reported (so the evidence reads as the raw file does). */
const UNIT_MB: Record<string, number> = {
  B: 1 / (1024 * 1024),
  KB: 1 / 1024,
  MB: 1,
  GB: 1024,
};

const mbOf = (n: string, unit: string): number =>
  Math.round(Number(n) * (UNIT_MB[unit] ?? NaN));

/** `footprint -p <pid>`'s total and its biggest dirty categories, in MB. */
export function parseFootprint(text: string): {
  footprint_mb: number | null;
  footprint_top_mb: Record<string, number>;
} {
  const total = /Footprint: ([\d.]+) (B|KB|MB|GB)\b/.exec(text);
  const cats = new Map<string, number>();
  for (const m of text.matchAll(
    /^\s*([\d.]+) (B|KB|MB|GB)\s+[\d.]+ (?:B|KB|MB|GB)\s+[\d.]+ (?:B|KB|MB|GB)\s+\d+\s+(.+?)\s*$/gm,
  )) {
    if (m[3] === "TOTAL") continue;
    cats.set(m[3]!, mbOf(m[1]!, m[2]!));
  }
  return {
    footprint_mb: total === null ? null : mbOf(total[1]!, total[2]!),
    footprint_top_mb: top(cats, 3),
  };
}

/** A thread parked in the kernel: what an idle worker's top of stack is, not where CPU goes. */
const IDLE_FRAMES = new Set([
  "mach_msg2_trap",
  "mach_msg_trap",
  "__workq_kernreturn",
  "__psynch_cvwait",
  "__psynch_mutexwait",
  "__semwait_signal",
  "semaphore_wait_trap",
  "kevent_id",
  "kevent64",
  "kevent",
  "__select",
  "__sigsuspend",
  "__ulock_wait",
  "__ulock_wait2",
  "start_wqthread",
  // fseventsd's /dev/fsevents reader, blocked waiting for the kernel.
  "read",
  "__read_nocancel",
  "kevent_qos",
]);

/** `sample`'s "Sort by top of stack" section: the busiest frames, idle waits left out. */
export function parseSampleTop(text: string): Record<string, number> {
  const at = text.indexOf("Sort by top of stack");
  if (at === -1) return {};
  const frames = new Map<string, number>();
  for (const line of text.slice(at).split("\n").slice(1)) {
    if (line.trim() === "") break;
    const m = /^\s+(.+?)\s{2,}(\d+)\s*$/.exec(line);
    if (m === null) continue;
    // `fn  (in lib) + 120  [0x…]`: the function and its image.
    const f = /^(.+?)\s+\(in ([^)]+)\)/.exec(m[1]!.trim());
    const fn = (f?.[1] ?? m[1]!).trim();
    if (IDLE_FRAMES.has(fn)) continue;
    const name = f === null ? fn : `${fn} (${f[2]})`;
    frames.set(name, (frames.get(name) ?? 0) + Number(m[2]));
  }
  return top(frames, TOP_FRAMES);
}

/** The file calls that change something on disk — the ones fseventsd turns into events. */
const MUTATING_CALLS = new Set([
  "write",
  "pwrite",
  "writev",
  "pwritev",
  "WrData",
  "WrMeta",
  "mkdir",
  "mkdirat",
  "rmdir",
  "unlink",
  "unlinkat",
  "rename",
  "renameat",
  "renamex_np",
  "renameatx_np",
  "truncate",
  "ftruncate",
  "link",
  "linkat",
  "symlink",
  "symlinkat",
  "chmod",
  "fchmod",
  "fchmodat",
  "chown",
  "fchown",
  "fchownat",
  "utimes",
  "futimes",
  "utimensat",
  "futimens",
  "setattrlist",
  "fsetattrlist",
  "setattrlistat",
  "setxattr",
  "fsetxattr",
  "removexattr",
  "fremovexattr",
  "clonefile",
  "clonefileat",
  "fclonefileat",
  "exchangedata",
]);

/**
 * `fs_usage -w -f filesys`'s mutating calls by process: each line is
 * `<time> <call>[<tier>] … <elapsed>[ W] <process>.<thread id>`.
 */
export function parseFsUsageWriters(text: string): Record<string, number> {
  const byProc = new Map<string, number>();
  for (const line of text.split("\n")) {
    const call = /^\S+\s+([A-Za-z_][\w]*)/.exec(line)?.[1];
    if (call === undefined || !MUTATING_CALLS.has(call)) continue;
    // The LAST elapsed column (greedy prefix): a path may hold spaces and numbers.
    const m = /^.*\s\d+\.\d{6}(?: W)?\s+(.+)\.\d+\s*$/.exec(line);
    if (m === null) continue;
    byProc.set(m[1]!, (byProc.get(m[1]!) ?? 0) + 1);
  }
  return top(byProc, TOP_WRITERS);
}

/** The first `max` bytes of a file, never more in memory. */
function readHead(path: string, max: number): Buffer {
  const fd = openSync(path, "r");
  try {
    const buf = Buffer.alloc(Math.min(fstatSync(fd).size, max));
    const n = readSync(fd, buf, 0, buf.length, 0);
    return buf.subarray(0, n);
  } finally {
    closeSync(fd);
  }
}

/** `20261130-224012`: a capture's file stamp, UTC. */
export function incidentStamp(t: number): string {
  return new Date(t * 1000)
    .toISOString()
    .replace(/\.\d+Z$/, "")
    .replaceAll("-", "")
    .replace("T", "-")
    .replaceAll(":", "");
}

/** Keep the incidents directory under {@link INCIDENTS_MAX_BYTES}: delete its oldest files first. */
export function pruneIncidents(
  dir: string,
  maxBytes = INCIDENTS_MAX_BYTES,
): void {
  const files = readdirSync(dir).flatMap((name) => {
    let st;
    try {
      st = statSync(join(dir, name));
    } catch (err) {
      // Gone between the listing and the stat (the other writer pruned it).
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return [];
      throw err;
    }
    return [{ path: join(dir, name), bytes: st.size, mtime: st.mtimeMs }];
  });
  let total = files.reduce((a, f) => a + f.bytes, 0);
  for (const f of files.sort((a, b) => a.mtime - b.mtime)) {
    if (total <= maxBytes) break;
    rmSync(f.path, { force: true, recursive: true });
    total -= f.bytes;
  }
}

/**
 * Start one tool, its stdout into `out` (or ignored) and its stderr into a
 * file beside it — never a pipe: this thread is held by the FSEvents stream's
 * run loop while the tools run, and a full pipe would stall them.
 */
function tool(argv: string[], out: string, stdout: "file" | "ignore") {
  const errPath = `${out}.stderr`;
  const proc = Bun.spawn(argv, {
    stdout: stdout === "file" ? Bun.file(out) : "ignore",
    stderr: Bun.file(errPath),
    env: { ...COMMAND_ENV },
  });
  return { name: argv[0]!, proc, errPath };
}

async function settled(
  t: ReturnType<typeof tool>,
  errors: string[],
): Promise<boolean> {
  const code = await t.proc.exited;
  let err = "";
  try {
    err = readFileSync(t.errPath, "utf8").trim().slice(0, 200);
  } finally {
    rmSync(t.errPath, { force: true });
  }
  if (code === 0) return true;
  errors.push(`${t.name} exited ${code}${err ? `: ${err}` : ""}`);
  return false;
}

/**
 * Take one capture: as root, `sample` and `fs_usage` of the first
 * {@link ROOT_TOOL_S} seconds and a `footprint` of fseventsd, started first so
 * they run inside the stream's window, each writing its own file under
 * `incidentsDir`; then the FSEvents stream on `/` for {@link STREAM_S}.
 */
export async function captureFseventsd(opts: {
  incidentsDir: string;
  at: number;
  trigger: string;
  fseventsdPid: number | undefined;
  isRoot: boolean;
}): Promise<FseventsdCapture> {
  const stamp = incidentStamp(opts.at);
  const file = (kind: string) =>
    join(opts.incidentsDir, `${stamp}.fseventsd-${kind}.txt`);
  const pid = opts.fseventsdPid;
  const root =
    opts.isRoot && pid !== undefined
      ? {
          sample: tool(
            [
              "sample",
              String(pid),
              String(ROOT_TOOL_S),
              "-file",
              file("sample"),
            ],
            file("sample"),
            "ignore",
          ),
          footprint: tool(
            ["footprint", "-p", String(pid)],
            file("footprint"),
            "file",
          ),
          fsUsage: tool(
            ["fs_usage", "-w", "-f", "filesys", "-t", String(ROOT_TOOL_S)],
            file("fs_usage"),
            "file",
          ),
        }
      : null;

  const tally = createPathTally();
  const stream = countFsEvents(STREAM_S, (p) => tally.add(p));
  const capture: FseventsdCapture = {
    at: opts.at,
    trigger: opts.trigger,
    seconds: Math.round(stream.seconds * 10) / 10,
    events: stream.events,
    dropped: stream.dropped,
    ids_per_s: Math.round(stream.idsPerS),
    top_dirs: tally.topDirs(),
    top_trees: tally.topTrees(),
  };
  if (root === null) return capture;

  const errors: string[] = [];
  const files: string[] = [];
  const read = (path: string) => readFileSync(path);
  let sampleTop: Record<string, number> = {};
  if (await settled(root.sample, errors)) {
    sampleTop = parseSampleTop(read(file("sample")).toString("utf8"));
    files.push(file("sample"));
  }
  let fp: ReturnType<typeof parseFootprint> = {
    footprint_mb: null,
    footprint_top_mb: {},
  };
  if (await settled(root.footprint, errors)) {
    fp = parseFootprint(read(file("footprint")).toString("utf8"));
    files.push(file("footprint"));
  }
  let writers: Record<string, number> = {};
  if (await settled(root.fsUsage, errors)) {
    const raw = readHead(file("fs_usage"), FS_USAGE_MAX_BYTES);
    writers = parseFsUsageWriters(raw.toString("utf8"));
    const gz = `${file("fs_usage")}.gz`;
    writeFileSync(gz, gzipSync(raw));
    files.push(gz);
  }
  rmSync(file("fs_usage"), { force: true });
  for (const kind of ["sample", "footprint"])
    if (!files.includes(file(kind))) rmSync(file(kind), { force: true });
  capture.root = {
    files,
    ...fp,
    sample_top: sampleTop,
    writers,
    errors,
  };
  return capture;
}
