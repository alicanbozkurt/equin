import { defineServerContribution } from "@plugins/framework/plugins/server-core/core";
import type { DbExecutor } from "@plugins/tasks/plugins/tasks-core/server";

/**
 * Something a task holds that its successor takes over when it hands off
 * (`handoff`): contributed by whoever wires that holding in (the `decisions`
 * child: the open decisions), so the take names none. Runs on the launch's
 * transaction once the successor exists; returns the line the successor's
 * brief says about what it took, or `null` when there was nothing.
 */
export interface HandoffCarryEntry {
  /** Unique (diagnostics). */
  id: string;
  carry: (
    fromTaskId: string,
    toTaskId: string,
    tx: DbExecutor,
  ) => Promise<string | null>;
}

export const CarryToken = defineServerContribution<HandoffCarryEntry>(
  "handoffCarry",
  { docLabel: (c) => c.id },
);

/** The registered carries (the booted plugin graph's). */
export function handoffCarries(): readonly HandoffCarryEntry[] {
  return CarryToken.getContributions();
}

/** Run `carries` in order; the lines they returned. */
export async function runCarries(
  carries: readonly HandoffCarryEntry[],
  fromTaskId: string,
  toTaskId: string,
  tx: DbExecutor,
): Promise<string[]> {
  const lines: string[] = [];
  for (const entry of carries) {
    const line = await entry.carry(fromTaskId, toTaskId, tx);
    if (line !== null) lines.push(line);
  }
  return lines;
}
