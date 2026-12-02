import { z } from "zod";

/**
 * The file the fs-latency monitor appends one tick to every 30 s, relative to
 * the monitors' log directory (`debug`'s `monitorLogsDir`). The monitor is this
 * plugin's `monitor` sub-plugin: it builds every line as a {@link WrittenTick},
 * which tsc holds to the reader's {@link MonitorTickSchema} below.
 */
export const FS_LATENCY_LOG_NAME = "fs-latency.jsonl";

/** How often the monitor ticks (its login service's schedule, launchd's `StartInterval`). */
export const MONITOR_INTERVAL_MS = 30_000;

const ProcSchema = z.object({
  pid: z.number(),
  age_s: z.number(),
  /** Resident size (MB, from ps), from 2026-11-09. */
  rss_mb: z.number().optional(),
});

/**
 * Why a root daemon whose plist is installed is not the monitor: its plist is
 * empty, does not parse, is not loaded by launchd, or is loaded and wrote no
 * tick lately. The user agent ticks in its place and says which.
 */
export const ROOT_DAEMON_PROBLEMS = [
  "empty",
  "invalid",
  "not-loaded",
  "not-writing",
] as const;
export type RootDaemonProblem = (typeof ROOT_DAEMON_PROBLEMS)[number];

export const RootDaemonStatusSchema = z.object({
  problem: z.enum(ROOT_DAEMON_PROBLEMS),
  /** The installed plist. */
  plist: z.string(),
  /** The root daemon's own stdout/stderr log. */
  stdio: z.string(),
  /** The one command that reinstalls it (sudo, from any directory). */
  fix: z.string(),
});
export type RootDaemonStatus = z.infer<typeof RootDaemonStatusSchema>;

const FootprintByNameSchema = z.object({
  /** Physical footprint of every process of this name, summed. */
  mb: z.number(),
  processes: z.number(),
  /** The largest single process of this name. */
  largest_mb: z.number(),
});
export type FootprintByName = z.infer<typeof FootprintByNameSchema>;

/**
 * The machine's memory as one tick saw it (from 2026-11-11): what competes
 * with the file cache for RAM. Sizes in MB; rates are deltas, absent on a
 * monitor's first tick.
 */
const MemorySchema = z.object({
  /** `kern.memorystatus_level`: the % of memory the kernel counts available (memory_pressure's "free percentage"). */
  available_pct: z.number(),
  /** `kern.memorystatus_vm_pressure_level`: 1 normal, 2 warning, 4 critical. */
  pressure_level: z.number(),
  free_mb: z.number(),
  /** File-backed pages: the file cache. */
  file_cache_mb: z.number(),
  anonymous_mb: z.number(),
  wired_mb: z.number(),
  /** Physical memory the compressor occupies (not what it holds). */
  compressor_mb: z.number(),
  swap_used_mb: z.number(),
  /**
   * Clean pages the pageout daemon took back since the last tick
   * (`vm.pageout_inactive_clean` + `vm.pageout_speculative_clean`): the file
   * cache reclaimed to make room. Small while the disk reads little and RAM
   * has room; anonymous memory demand (an app allocating) is what drives it
   * on a disk-quiet tick (`memory-pressure`).
   */
  file_reclaim_mb_s: z.number().optional(),
  /** Fresh anonymous memory handed out (zero-filled pages): the allocation rate. */
  zero_fill_mb_s: z.number().optional(),
  pageouts_mb_s: z.number().optional(),
  swapouts_mb_s: z.number().optional(),
  /**
   * The largest memory users by physical footprint, by process name, the
   * biggest few: the name's total MB, how many processes share it and the
   * largest one's MB — so a name a hundred Chrome renderers share never reads
   * as one 22 GB process (report-1796247982-10dz6f, 2026-12-02). Without root
   * only the user's own processes are readable (WindowServer and system
   * daemons are not). From 2026-12-02; before it, `top_footprint_mb` held the
   * totals alone (no longer read).
   */
  top_footprint: z.record(z.string(), FootprintByNameSchema).optional(),
});
type Memory = z.infer<typeof MemorySchema>;
/** The memory a tick writes: every field, the largest users included. */
type WrittenMemory = Memory & {
  top_footprint: Record<string, FootprintByName>;
};

/**
 * Why fseventsd is busy, captured by the monitor while it is (from
 * 2026-11-30): taken when fseventsd's CPU or the FSEvents id rate has been
 * over its io-health rule's hold bar for {@link FSEVENTSD_CAPTURE_HOT_TICKS}
 * ticks in a row, at most once per cooldown, so every hour a `daemon-cpu:
 * fseventsd` or `fsevents-flood` finding holds has one to name its cause.
 * Counts are `{ name: count }`, the biggest few.
 */
export const FseventsdCaptureSchema = z.object({
  /** Epoch seconds the capture started. */
  at: z.number(),
  /** What made it due, in words ("fseventsd 103 % CPU for 3 ticks"). */
  trigger: z.string(),
  /**
   * An FSEvents stream on `/` for `seconds` (no root): the events fseventsd
   * delivered, by parent directory and by tree (the path's first five
   * components). Delivered events come after its coalescing, so the counts
   * are a lower bound; `ids_per_s` is the events generated over the window.
   */
  seconds: z.number(),
  events: z.number(),
  /** Delivered events standing for ones fseventsd dropped (MustScanSubDirs / UserDropped / KernelDropped). */
  dropped: z.number(),
  ids_per_s: z.number(),
  top_dirs: z.record(z.string(), z.number()),
  top_trees: z.record(z.string(), z.number()),
  /** Root only: what fseventsd itself does, and who writes. */
  root: z
    .object({
      /** The raw captures, under the monitor's `fs-latency-incidents/`. */
      files: z.array(z.string()),
      /** `footprint`: fseventsd's physical footprint (MB), and its biggest dirty categories (MB). */
      footprint_mb: z.number().nullable(),
      footprint_top_mb: z.record(z.string(), z.number()),
      /** `sample`: fseventsd's busiest top-of-stack frames (samples), its threads' idle waits left out. */
      sample_top: z.record(z.string(), z.number()),
      /** `fs_usage -f filesys`: mutating file calls (write, create, rename, unlink, …) by process. */
      writers: z.record(z.string(), z.number()),
      /** A tool that failed, with its error; the capture keeps what the others gave. */
      errors: z.array(z.string()),
    })
    .optional(),
});
export type FseventsdCapture = z.infer<typeof FseventsdCaptureSchema>;

/**
 * fseventsd's peak resident size under one pid, carried by the monitor from
 * tick to tick in its state file (from 2026-12-01): the most `ps` RSS it has
 * seen this fseventsd at since it first saw the pid, when, and when it first
 * reached io-health's stuck bar (`fseventsdStuckRssMb`; null while it never
 * has). A new pid starts over. A stuck fseventsd never returns its memory
 * until it is restarted, but its RSS can fall as the kernel compresses it
 * (49 GB footprint at 25 MB RSS on 2026-11-10), so the peak — not the
 * current size — is what says the state is still there.
 */
export const FseventsdPeakSchema = z.object({
  pid: z.number(),
  /** The highest RSS (MB, ps) seen under this pid. */
  rss_mb: z.number(),
  /** Epoch seconds of the tick that first saw that peak. */
  at: z.number(),
  /** Epoch seconds of the first tick at or over the stuck bar, or null. */
  over_at: z.number().nullable(),
});
export type FseventsdPeak = z.infer<typeof FseventsdPeakSchema>;

/** Consecutive hot ticks before a capture: a build's spike is not a pinned daemon. */
export const FSEVENTSD_CAPTURE_HOT_TICKS = 3;

/**
 * One line of `fs-latency.jsonl`, reduced to what the detector reads (unknown
 * keys are dropped). Fields the monitor added over time are optional, so the
 * recorded history from 2026-11-03 parses as it was written: the first tick
 * has no rates (they are deltas), `corecaptured` arrived on 2026-11-04 16:00,
 * `daemon_procs` later, and the root-only keys exist only while it runs as root.
 */
export const MonitorTickSchema = z.object({
  /** Epoch seconds. */
  t: z.number(),
  iso: z.string(),
  /** Slowest single cold probe op of the tick (ms), either tier. */
  max_op_ms: z.number(),
  fg: z.object({ max_op: z.number(), rename_max: z.number().optional() }),
  bg: z.object({ max_op: z.number(), rename_max: z.number().optional() }),
  /** Per canary group: page residency vs seconds since it was last read. */
  canary: z.array(z.object({ age_s: z.number(), resident: z.number() })),
  load1: z.number(),
  /** %CPU of each watched system daemon (fseventsd, syspolicyd, …). */
  daemon_cpu: z.record(z.string(), z.number()),
  new_vnodes_s: z.number().optional(),
  disk_read_ops_s: z.number().optional(),
  disk_read_mb_s: z.number().optional(),
  /** Device time per read op (ms); null when the tick read nothing. */
  disk_read_ms_per_op: z.number().nullable().optional(),
  /** Legacy (2026-11-04): corecaptured alone, before `daemon_procs`. */
  corecaptured: ProcSchema.nullable().optional(),
  /** pid and age of each watched daemon that is running. */
  daemon_procs: z.record(z.string(), ProcSchema).optional(),
  /** Root only: top disk readers since the last tick (MB/s by process name). */
  disk_readers_mb_s: z.record(z.string(), z.number()).nullable().optional(),
  /** User agent only: a root daemon is installed but not writing (absent when none is installed). */
  root_daemon: RootDaemonStatusSchema.optional(),
  /** Processes in uninterruptible wait as the tick ran, by name (from 2026-11-05). */
  uninterruptible: z.record(z.string(), z.number()).optional(),
  /**
   * The system's current FSEvents event id (from 2026-11-09): one id per
   * event, so its rate between two ticks of the same fseventsd is the
   * machine's file-event volume (`fsevents-flood`). It restarts near 0 when
   * fseventsd is relaunched after an unclean exit (it destroys its history).
   */
  fsevents_event_id: z.number().optional(),
  /** The machine's memory (from 2026-11-11). */
  memory: MemorySchema.optional(),
  /** Why fseventsd is busy, on the tick that captured it (from 2026-11-30). */
  fseventsd_capture: FseventsdCaptureSchema.optional(),
  /** A capture that was due and threw: its error, on the tick that tried. */
  fseventsd_capture_error: z.string().optional(),
  /** fseventsd's peak RSS under its current pid (from 2026-12-01; absent while fseventsd is not running). */
  fseventsd_peak: FseventsdPeakSchema.optional(),
});
export type MonitorTick = z.infer<typeof MonitorTickSchema>;

/**
 * Parse one complete line of the log. Throws on a line that is not a tick: the
 * monitor writes each line in one append, so a malformed one is a format
 * change on its side that this schema must follow, not noise to skip.
 */
export function parseTickLine(line: string): MonitorTick {
  return MonitorTickSchema.parse(JSON.parse(line));
}

/** A reader field the monitor no longer writes, kept so the recorded history parses. */
type LegacyTickField = "corecaptured";

/** One cold-probe tier's readings (ms). */
export interface ProbeReading {
  lstat_p50: number;
  lstat_max: number;
  lstat_sum: number;
  readdir500: number;
  /** The slowest lstat or readdir: the cold metadata ops (`metadata-stall`). */
  max_op: number;
  /**
   * The slowest of a burst of renames of one file within its own directory.
   * Not part of `max_op`: a rename waits on the volume's rename serialization
   * (a bulk directory-tree mutation elsewhere on the volume — `bun install`
   * moving package dirs, `rm -rf` of a tree — holds every rename), not on a cold
   * lookup, so it is its own rule (`rename-stall`).
   */
  rename_max: number;
}

type DaemonProc = z.infer<typeof ProcSchema>;

/**
 * One line exactly as the monitor writes it today — what the reader parses
 * plus the evidence it only carries along (`report.ts`, a human reading the
 * log). Held to the reader by the two assertions below: every line written
 * parses, and every field the reader knows (but the legacy one) is written, so
 * a renamed or added reader field is a tsc error in the monitor, not a
 * detector that silently reads `undefined`.
 */
export interface WrittenTick {
  t: number;
  iso: string;
  fg: ProbeReading;
  bg: ProbeReading;
  max_op_ms: number;
  stall: boolean;
  canary: { age_s: number; resident: number }[];
  vnodes: number;
  maxvnodes: number;
  /** Rates are deltas: absent on a monitor's first tick. */
  new_vnodes_s?: number;
  recycled_vnodes_s?: number;
  disk_read_ops_s?: number;
  disk_write_ops_s?: number;
  disk_read_mb_s?: number;
  disk_read_ms_per_op?: number | null;
  load1: number;
  daemon_cpu: Record<string, number>;
  daemon_procs: Record<string, Required<DaemonProc>>;
  /** The current FSEvents event id (FSEventsGetCurrentEventId), from 2026-11-09. */
  fsevents_event_id: number;
  /** Root only (absent otherwise); null on the first root tick (no delta yet). */
  disk_readers_mb_s?: Record<string, number> | null;
  disk_read_attributed_mb_s?: number | null;
  disk_read_born_mb_s?: number | null;
  fseventsd_logs?: string[] | null;
  /** Root only: the `fs_usage` capture taken on a stall. */
  incident?: string;
  /** User agent only, while a root daemon's plist is installed but it does not write. */
  root_daemon?: RootDaemonStatus;
  /** Processes in uninterruptible wait (ps state U) as the tick ran: count by name, the busiest few. */
  uninterruptible: Record<string, number>;
  memory: WrittenMemory;
  /** On the tick that took it: why fseventsd is busy. */
  fseventsd_capture?: FseventsdCapture;
  /** A capture that was due and threw: its error (the tick is still written). */
  fseventsd_capture_error?: string;
  /** fseventsd's peak RSS under its current pid; absent while fseventsd is not running. */
  fseventsd_peak?: FseventsdPeak;
}

type Holds<T extends true> = T;
/** Every line the monitor writes parses as a tick. */
export type _WrittenTickParses = Holds<
  WrittenTick extends z.input<typeof MonitorTickSchema> ? true : false
>;
/** Every field the reader reads is one the monitor writes. */
export type _ReaderFieldsWritten = Holds<
  [Exclude<keyof MonitorTick, keyof WrittenTick | LegacyTickField>] extends [
    never,
  ]
    ? true
    : false
>;
