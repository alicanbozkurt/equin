import { z } from "zod";

/** The host's files in its services dir (`data-dirs`). */
export const HOST_FILES = {
  socket: "host.sock",
  pid: "host.pid",
  lock: "host.lock",
  status: "status.json",
} as const;

/** Origin of the host's HTTP routes over its Unix socket (the host is not on TCP). */
export const HOST_ORIGIN = "http://browser-engine";

/**
 * A lease on the host (WebSocket upgrade): while any is open the host never
 * exits for idleness and keeps its browser started, so the first tab opens
 * without waiting for Chromium. Main's backend holds one while the "Keep the
 * browser engine running" setting is on (`machine/internal/resident.ts`); the
 * lease ends with the holder, so a backend that dies lets the host idle out.
 */
export const HOLD_PATH = "/hold";

/** `POST /shutdown {reason}`: close every page (persisting the profile) and exit. */
export const HostShutdownBodySchema = z.object({ reason: z.string() });

/**
 * What a backend reads of `status.json`: the host's identity, enough to judge
 * it (use it, replace it, wait for it). Every host version writes these, so a
 * backend can always tell a running host from a failed launch and replace an
 * older one — the counts below are the host's own and NOT read here (zod
 * drops them), so a count added in one version never leaves the previous
 * version's host unreadable (report-1795992221-e9g1kd: an older host without
 * `holders` read as `unreadable`, so main waited out a launch the running
 * host's lock refused instead of replacing it). Changing these fields is a
 * change every backend must understand: bump `ENGINE_PROTOCOL`.
 * `ready` while it serves; `exited` is its last write on a clean exit.
 * `ready` for a dead pid is a host that died without saying so.
 */
export const EngineHostStatusSchema = z.object({
  /** The wire protocol (`ENGINE_PROTOCOL`) this host speaks. */
  protocol: z.number().int(),
  /** Content hash of the host's own source (`bin/`, `shared/`, `core/`). */
  codeId: z.string(),
  pid: z.number().int(),
  /** The namespace whose backend launched it — the one that may replace it. */
  launchedBy: z.string(),
  startedAt: z.string(),
  state: z.enum(["ready", "exited"]),
  exitReason: z.string().nullable(),
  updatedAt: z.string(),
});
export type EngineHostStatus = z.infer<typeof EngineHostStatusSchema>;

/** What the host writes: its identity plus its own counts, for a person reading the file. */
export interface EngineHostStatusFile extends EngineHostStatus {
  /** Remote pages open (attached or not). */
  pages: number;
  /** Tab sockets attached right now. */
  sockets: number;
  /** Leases held on the host ({@link HOLD_PATH}) right now. */
  holders: number;
  /** When the host exits for want of pages, sockets and leases; `null` while any is open. */
  idleExitAt: string | null;
}

/** The machine's engine host as a backend reads it. */
export type EngineStatus =
  | { kind: "absent" }
  | { kind: "running"; host: EngineHostStatus }
  | { kind: "exited"; host: EngineHostStatus }
  | { kind: "died"; host: EngineHostStatus }
  | { kind: "unreadable"; reason: string };
