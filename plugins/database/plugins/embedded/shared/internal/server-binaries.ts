// The server binaries' own facts, shared by the start script, the smoke test
// (`smoke.ts`) and the major upgrade (`major-upgrade`): their major version and
// the library aliases they load.
import { symlink } from "node:fs/promises";
import {
  exists,
  lstat,
  readFile,
} from "@plugins/packages/plugins/timed-fs/core";
import { basename, dirname, join } from "node:path";
import { spawnCaptured } from "@plugins/infra/plugins/spawn/core";

/** The major version of the server at `binDir`, as `postgres --version` says. */
export async function serverMajor(binDir: string): Promise<number> {
  const postgres = join(binDir, "postgres");
  const result = await spawnCaptured([postgres, "--version"], {
    timeoutMs: 30_000,
  });
  const m = /\(PostgreSQL\) (\d+)/.exec(result.stdout);
  if (result.exitCode !== 0 || m === null) {
    throw new Error(
      `pg: \`${postgres} --version\` did not name a version (${result.ended}): ${result.stdout}${result.stderr}`,
    );
  }
  return Number(m[1]);
}

/**
 * Hydrate the unversioned library aliases PG's loader needs (`libicuuc.dylib`,
 * `libicuuc.so.60`, …) from the manifest shipped inside the platform package.
 *
 * This is the ONLY thing that creates them. The platform package declares a
 * `postinstall` (`hydrate-symlinks.js`) that would, but bun does not run
 * lifecycle scripts for untrusted dependencies and nothing in this repo lists
 * these packages in `trustedDependencies` — so the manifest is load-bearing on
 * every install and, more sharply, on every shipped release: a cross-built
 * bundle's native tree has never been hydrated by anything on the build host, so
 * the aliases come into existence on the target box or not at all.
 *
 * Hence no early return on a missing manifest. Absent, PG fails much later with
 * a missing-shared-library error naming a file nobody ever asked for; here we can
 * still name the real cause.
 */
export async function ensureSymlinks(binDir: string): Promise<void> {
  const pkgRoot = dirname(dirname(binDir)); // native/bin -> package root
  const manifestPath = join(pkgRoot, "native", "pg-symlinks.json");
  if (!(await exists(manifestPath))) {
    throw new Error(
      [
        `pg: symlink manifest not found at ${manifestPath}`,
        "",
        "Every @embedded-postgres/<platform> package ships this file in its `native/`",
        "dir, and it is what creates the unversioned library aliases PG's loader",
        "resolves against — without it the cluster cannot start.",
        "",
        "A release bundle gets it from `cpSync` of the whole `native/` tree; if it is",
        "missing here, that vendoring step dropped it. In dev, re-run `bun install`.",
      ].join("\n"),
    );
  }

  const entries: Array<{ source: string; target: string }> = JSON.parse(
    await readFile(manifestPath, "utf-8"),
  );
  for (const { source, target } of entries) {
    const linkPath = join(pkgRoot, target);
    try {
      await lstat(linkPath);
      continue; // already exists
      // eslint-disable-next-line promise-safety/no-bare-catch
    } catch {}
    try {
      await symlink(basename(source), linkPath);
    } catch (err: any) {
      if (err.code !== "EEXIST") throw err;
    }
  }
}
