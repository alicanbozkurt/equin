import type { z } from "zod";

/**
 * The session a fixup runs on: one database of the upgraded cluster, as its
 * superuser, while every backend is held. A read is parsed by the schema it
 * names (no unparsed rows); a statement whose result is not read executes.
 */
export interface FixupSession {
  /** The database this session is on. */
  readonly database: string;
  rows<T>(sql: string, row: z.ZodType<T>): Promise<T[]>;
  execute(sql: string): Promise<void>;
}

/**
 * Work a plugin needs done on every database after the cluster crosses a
 * Postgres major — what `pg_upgrade` cannot carry over (an index or a stored
 * generated column whose meaning the new major changed). A plugin contributes
 * it from its own `pg-upgrade-fixup/index.ts` (default export: one fixup or an
 * array), collected at build time, so the upgrader names no contributor.
 *
 * - `crossing`: the major whose upgrade needs it — it runs on an upgrade that
 *   arrives at or crosses it (`from < crossing <= to`).
 * - `perDatabase`: run once per connectable database, IN PARALLEL across
 *   databases, before the backends come back. It must be idempotent (an
 *   interrupted window runs it again) and decide for itself whether the
 *   database holds its tables (a database of another composition, or `postgres`,
 *   may not).
 */
export interface MajorUpgradeFixup {
  readonly kind: "major-upgrade-fixup";
  readonly id: string;
  readonly crossing: number;
  /** Why the new major needs it, in words (the release note it answers). */
  readonly why: string;
  readonly perDatabase: (session: FixupSession) => Promise<void>;
}

export function defineMajorUpgradeFixup(
  spec: Omit<MajorUpgradeFixup, "kind">,
): MajorUpgradeFixup {
  if (!/^[a-z0-9][a-z0-9./-]*$/.test(spec.id)) {
    throw new Error(
      `major-upgrade fixup id ${JSON.stringify(spec.id)}: lowercase, dots, slashes and dashes only`,
    );
  }
  if (!Number.isInteger(spec.crossing) || spec.crossing < 2) {
    throw new Error(
      `major-upgrade fixup ${spec.id}: crossing must be a Postgres major`,
    );
  }
  return { kind: "major-upgrade-fixup", ...spec };
}

export function isMajorUpgradeFixup(x: unknown): x is MajorUpgradeFixup {
  return (
    typeof x === "object" &&
    x !== null &&
    (x as { kind?: unknown }).kind === "major-upgrade-fixup"
  );
}

/** The fixups an upgrade from → to runs: those whose major it arrives at or crosses. */
export function fixupsFor(
  all: readonly MajorUpgradeFixup[],
  from: number,
  to: number,
): MajorUpgradeFixup[] {
  return all.filter((f) => from < f.crossing && f.crossing <= to);
}
