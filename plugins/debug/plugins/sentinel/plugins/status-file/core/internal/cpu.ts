import { z } from "zod";

// The machine's cores, as the watcher reads them every tick: how much of them
// normal-priority (not darwinbg) work held over the last minute, and — while
// that is nearly all of them — the CPU saturation finding.
//
// Why normal priority: on 2026-12-01 54 agent-started spinners held all 18
// cores at normal priority for ~17 min. Every darwinbg thread starved, one of
// them (a `taskpolicy -b`) inside posix_spawn holding a kernel lock with no
// priority inheritance; launchd, then watchdogd, blocked behind it and the
// kernel watchdog rebooted the Mac. Saturation by darwinbg work starves
// nothing below it; the busy-host fraction alone cannot tell the two apart
// (≥ 90 % busy for 6–16 min happened on 11-25 and 11-28 without harm; who
// held it, at what priority, was not recorded).

/** Who a process works for, as far as its ancestry says. */
export const CpuOwnerSchema = z.discriminatedUnion("kind", [
  /** A descendant of this agent conversation's Claude Code process. */
  z.object({ kind: z.literal("agent"), conversationId: z.string() }),
  /** Anything else: the user's apps, backends, an orphan whose parent died. */
  z.object({ kind: z.literal("other") }),
]);
export type CpuOwner = z.infer<typeof CpuOwnerSchema>;

/**
 * What the watcher did about a process: moved it to the background tier,
 * found it there already, could not (the write did not take, or it exited),
 * or left it alone because no agent owns it.
 */
export const CpuActionSchema = z.enum([
  "demoted",
  "already-background",
  "failed",
  "gone",
  "left",
]);
export type CpuAction = z.infer<typeof CpuActionSchema>;

/** One busy normal-priority process of the finding. */
export const CpuHogSchema = z.object({
  pid: z.number().int(),
  /** The kernel's name for it (cut at 31 bytes). */
  name: z.string(),
  /** CPU it used over the window, in cores. */
  cores: z.number(),
  owner: CpuOwnerSchema,
  action: CpuActionSchema,
});
export type CpuHog = z.infer<typeof CpuHogSchema>;

/** The most processes a finding names; the rest are counted. */
export const CPU_HOGS_MAX = 20;

/** The most owning conversations a finding names. */
export const CPU_OWNERS_MAX = 50;

/** One agent conversation whose processes are among the busy ones. */
export const CpuSaturationOwnerSchema = z.object({
  conversationId: z.string(),
  /** Its busy normal-priority processes, and how many were demoted this tick. */
  processes: z.number().int(),
  demoted: z.number().int(),
  /** Their CPU over the window, in cores. */
  cores: z.number(),
});
export type CpuSaturationOwner = z.infer<typeof CpuSaturationOwnerSchema>;

export const CpuSaturationSchema = z.object({
  /** When the saturation was raised (epoch ms). */
  since: z.number(),
  /** Every agent conversation owning a busy process, busiest first. */
  owners: z.array(CpuSaturationOwnerSchema).max(CPU_OWNERS_MAX),
  /** The busiest normal-priority processes over the window, busiest first. */
  hogs: z.array(CpuHogSchema).max(CPU_HOGS_MAX),
  /** Normal-priority processes busy over the window beyond `hogs`. */
  moreHogs: z.number().int(),
  /** Processes moved to the background tier since `since`. */
  demoted: z.number().int(),
});
export type CpuSaturation = z.infer<typeof CpuSaturationSchema>;

/** One tick's reading of the cores. */
export const CpuReadingSchema = z.object({
  cores: z.number().int().positive(),
  /** CPU normal-priority processes of this account used over the window, in cores. */
  foregroundCores: z.number(),
  /** The span the reading covers (up to the detector's window). */
  windowMs: z.number(),
  /** Raised and not cleared yet; null while the machine is not saturated. */
  saturated: CpuSaturationSchema.nullable(),
});
export type CpuReading = z.infer<typeof CpuReadingSchema>;

/**
 * The detector's bounds, with the data they come from.
 *
 * - Window 60 s, judged once it spans ≥ 50 s: "within about a minute" — the
 *   watchdog fires 90 s after launchd blocks, which can be any time once
 *   darwinbg starves.
 * - Raise at ≥ 80 % of the cores held by normal-priority work over the
 *   window; clear under 60 %. On 12-01 the spinners plus Chrome held
 *   12.5–18 of 18 cores, tick by tick (health-owners, 01:03–01:18).
 * - A process is a hog from 0.1 core over the window: each of the 54
 *   spinners got ~0.3.
 */
export const CPU_SATURATION_THRESHOLDS = {
  windowMs: 60_000,
  minSpanMs: 50_000,
  raiseFraction: 0.8,
  clearFraction: 0.6,
  hogCores: 0.1,
} as const;
