import { spawnCaptured } from "@plugins/infra/plugins/spawn/core";
import type { UpgradeStep } from "../../core";

/**
 * A step of the upgrade failed. Carries the step and the end of the failing
 * tool's output, which the failure report quotes.
 */
export class UpgradeStepError extends Error {
  constructor(
    readonly step: UpgradeStep,
    message: string,
    readonly outputTail: string = "",
    options?: { cause?: unknown },
  ) {
    super(message, options);
    this.name = "UpgradeStepError";
  }
}

const TAIL_LINES = 40;

export function tailOf(text: string): string {
  return text.trimEnd().split("\n").slice(-TAIL_LINES).join("\n");
}

/**
 * Run one tool of a step; a non-zero exit (or our bound firing) throws an
 * `UpgradeStepError` naming the step, how it ended and its output's tail.
 * Every bound is a wedge-breaker far above the measured time (P0), never a
 * latency target: a tool that outlives it is stuck, not slow.
 */
export async function runTool(
  step: UpgradeStep,
  argv: string[],
  opts: {
    timeoutMs: number;
    cwd?: string;
    env?: Record<string, string | undefined>;
  },
): Promise<string> {
  const r = await spawnCaptured(argv, {
    timeoutMs: opts.timeoutMs,
    cwd: opts.cwd,
    env: opts.env,
    mergeStderr: true,
  });
  if (r.exitCode !== 0 || r.timedOut) {
    const what = argv[0]!.split("/").at(-1)!;
    throw new UpgradeStepError(
      step,
      `${what} ${argv.slice(1, 3).join(" ")} failed (${r.ended})`,
      tailOf(r.stdout),
    );
  }
  return r.stdout;
}

/** Run `fn` over `items`, at most `limit` at once; every item runs, the first failure is thrown after. */
export async function forEachLimited<T>(
  items: readonly T[],
  limit: number,
  fn: (item: T) => Promise<void>,
): Promise<void> {
  let next = 0;
  const errors: unknown[] = [];
  const worker = async () => {
    while (next < items.length) {
      const item = items[next++]!;
      try {
        await fn(item);
      } catch (err) {
        errors.push(err);
      }
    }
  };
  await Promise.all(
    Array.from({ length: Math.max(1, Math.min(limit, items.length)) }, worker),
  );
  if (errors.length === 1) throw errors[0];
  if (errors.length > 1) {
    throw new AggregateError(
      errors,
      `${errors.length} of ${items.length} failed: ${errors.map((e) => (e instanceof Error ? e.message : String(e))).join("; ")}`,
    );
  }
}
