import { mkdir, symlink } from "node:fs/promises";
import { dirname, join } from "node:path";
import { exists } from "@plugins/packages/plugins/timed-fs/core";
import type { ExecContext } from "@plugins/infra/plugins/jobs/plugins/supervised-job/core";
import { ensureDep } from "@plugins/infra/plugins/deps/deps";
import { packageCopyDir } from "@plugins/infra/plugins/deps/plugins/package-copy/deps";
import {
  postgresBinaries,
  postgresBinariesPrevious,
} from "@plugins/database/plugins/embedded/plugins/binaries/deps";
import { pgClientPrevious } from "@plugins/database/plugins/client-tools/plugins/binaries/deps";
import { pgClientBin } from "@plugins/database/plugins/client-tools/server";
import {
  ensureSymlinks,
  PG_MAJOR,
  serverMajor,
} from "@plugins/database/plugins/embedded/server";

/**
 * One cluster's tools, as pg_upgrade needs them: the `@embedded-postgres`
 * server binaries (`postgres`, `pg_ctl`, `initdb`) and the `@equin/pg-client`
 * tools of the same release, which ship in two packages.
 */
export interface UpgradeSide {
  major: number;
  serverBin: string;
  clientBin: string;
}

/** What `pg_upgrade` checks in each bin dir (`check_bin_dir()`, src/bin/pg_upgrade/exec.c). */
const SERVER_TOOLS = ["postgres", "pg_ctl", "initdb"] as const;
const OLD_CLIENT_TOOLS = ["pg_controldata", "pg_resetwal"] as const;
const NEW_CLIENT_TOOLS = [
  "pg_controldata",
  "pg_resetwal",
  "pg_upgrade",
  "pg_dump",
  "pg_dumpall",
  "pg_restore",
  "psql",
  "vacuumdb",
] as const;

/** Either side, resolved — or why it could not be. */
export type ResolvedSides =
  | { kind: "ok"; from: UpgradeSide; to: UpgradeSide }
  | { kind: "missing"; from: string[]; to: string[] };

/**
 * The binaries main declares for an upgrade from `fromMajor` to `PG_MAJOR`:
 * the previous-major ones (`postgres-binaries-previous`, `pg-client-previous`)
 * and the current ones (`postgres-binaries`, `@equin/pg-client`), each checked
 * to BE the major it is used as — an alias still on `PG_MAJOR` (before the
 * first bump) is not a PostgreSQL `PG_MAJOR − 1`.
 *
 * Installs the package copies when absent (a file copy each, ≈330 MB for a
 * server). A release host passes its vendored trees instead (P6).
 */
export async function resolveDeclaredSides(
  fromMajor: number,
  exec: ExecContext,
): Promise<ResolvedSides> {
  const missing = { from: [] as string[], to: [] as string[] };
  if (fromMajor !== PG_MAJOR - 1) {
    missing.from.push(
      `the binaries of PostgreSQL ${fromMajor} (main declares only ${PG_MAJOR} and ${PG_MAJOR - 1})`,
    );
    return { kind: "missing", ...missing };
  }
  const from = await settle(async () => ({
    major: fromMajor,
    serverBin: nativeBin(await ensureDep(postgresBinariesPrevious, exec)),
    clientBin: nativeBin(await ensureDep(pgClientPrevious, exec)),
  }));
  const to = await settle(async () => ({
    major: PG_MAJOR,
    serverBin: nativeBin(await ensureDep(postgresBinaries, exec)),
    clientBin: dirname(await pgClientBin("pg_upgrade")),
  }));
  if (from.kind === "error") missing.from.push(from.error);
  else missing.from.push(...(await sideProblems(from.value, OLD_CLIENT_TOOLS)));
  if (to.kind === "error") missing.to.push(to.error);
  else missing.to.push(...(await sideProblems(to.value, NEW_CLIENT_TOOLS)));
  if (missing.from.length > 0 || missing.to.length > 0) {
    return { kind: "missing", ...missing };
  }
  return {
    kind: "ok",
    from: (from as { value: UpgradeSide }).value,
    to: (to as { value: UpgradeSide }).value,
  };
}

/** What a side lacks: a tool absent, or server binaries of another major. */
export async function sideProblems(
  side: UpgradeSide,
  clientTools: readonly string[],
): Promise<string[]> {
  const problems: string[] = [];
  for (const tool of SERVER_TOOLS) {
    if (!(await exists(join(side.serverBin, tool)))) problems.push(tool);
  }
  for (const tool of clientTools) {
    if (!(await exists(join(side.clientBin, tool)))) problems.push(tool);
  }
  if (problems.length > 0) return problems;
  await ensureSymlinks(side.serverBin);
  const major = await serverMajor(side.serverBin);
  if (major !== side.major) {
    problems.push(
      `postgres at ${side.serverBin} is PostgreSQL ${major}, not ${side.major}`,
    );
  }
  return problems;
}

/**
 * One bin dir per side, as `pg_upgrade -b/-B` take it: symlinks to the server
 * binaries and to the client tools beside them. A symlinked `pg_ctl` and
 * `postgres` resolve their own real path (Postgres's `find_my_exec`), so each
 * finds its libraries and share dir in its own package.
 */
export async function assembleBinDir(
  side: UpgradeSide,
  dir: string,
): Promise<string> {
  await mkdir(dir, { recursive: true });
  await ensureSymlinks(side.serverBin);
  for (const tool of SERVER_TOOLS) {
    await symlink(join(side.serverBin, tool), join(dir, tool));
  }
  for (const tool of NEW_CLIENT_TOOLS) {
    const target = join(side.clientBin, tool);
    if (await exists(target)) await symlink(target, join(dir, tool));
  }
  return dir;
}

function nativeBin(ready: Parameters<typeof packageCopyDir>[0]): string {
  return join(packageCopyDir(ready), "native", "bin");
}

async function settle<T>(
  fn: () => Promise<T>,
): Promise<{ kind: "ok"; value: T } | { kind: "error"; error: string }> {
  try {
    return { kind: "ok", value: await fn() };
  } catch (err) {
    // Not swallowed: a side that cannot be had is the plan's `blocked`, said
    // in its words (the install's own error).
    return {
      kind: "error",
      error: err instanceof Error ? err.message : String(err),
    };
  }
}
