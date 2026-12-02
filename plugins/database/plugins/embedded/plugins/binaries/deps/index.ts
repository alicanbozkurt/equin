import type { DepTarget } from "@plugins/infra/plugins/deps/deps";
import { defineDep } from "@plugins/infra/plugins/deps/deps";
import { npmPackageCopy } from "@plugins/infra/plugins/deps/plugins/package-copy/deps";

/** `darwin-arm64` …: the platform tag the server packages are named by. */
function platformTag(target: DepTarget): string {
  const tags: Record<string, Record<string, string>> = {
    darwin: { arm64: "darwin-arm64", x64: "darwin-x64" },
    linux: { arm64: "linux-arm64", x64: "linux-x64" },
  };
  const tag = tags[target.platform]?.[target.arch];
  if (tag === undefined) {
    throw new Error(
      `pg: no embedded Postgres build for ${target.platform}/${target.arch}`,
    );
  }
  return tag;
}

/** `@embedded-postgres/<platform>`, the package carrying this target's server binaries. */
function serverPackage(target: DepTarget): string {
  return `@embedded-postgres/${platformTag(target)}`;
}

/**
 * `embedded-postgres-previous-<platform>`: the npm alias
 * (`npm:@embedded-postgres/<platform>@…`, `database/embedded`'s package.json)
 * carrying this target's previous-major server binaries.
 */
function previousServerPackage(target: DepTarget): string {
  return `embedded-postgres-previous-${platformTag(target)}`;
}

/**
 * The embedded cluster's server binaries (`postgres`, `initdb`, `pg_ctl` and
 * their libraries): a copy of this platform's `@embedded-postgres` package
 * outside the checkout, so a `bun install` that moves the package never
 * replaces the binary under the running postmaster, and the next start does
 * not silently run a new version.
 *
 * Run by the cluster's start script on the install main declares, from the
 * cluster's next full restart, falling back to the last install it started on
 * when that start fails. A move of the package lands only once its smoke test
 * has started a throwaway cluster on it (and refused a new major: the data
 * must be migrated first, and no procedure exists yet).
 */
export const postgresBinaries = defineDep({
  id: "postgres-binaries",
  owner: "database/embedded/binaries",
  description:
    "The embedded Postgres server binaries the gateway runs the cluster from, copied out of main's checkout",
  sizeHint: "≈330 MB",
  source: npmPackageCopy({
    workspace: "plugins/database/plugins/embedded",
    package: serverPackage,
    admission: {
      none: "the cluster's start waits on it (a file copy), and that start must never queue behind the background lane it unblocks",
    },
  }),
  daemon: {
    holder: "machine-postgres",
    appliesAt:
      "the cluster's next full restart (a reattach keeps the running postmaster)",
  },
  smoke: {
    name: "postgres-binaries starts a throwaway cluster",
    argv: [
      "./equin",
      "run",
      "plugins/database/plugins/embedded/scripts/smoke.ts",
    ],
    timeoutMs: 10 * 60_000,
  },
});

/**
 * The previous major's server binaries: the oldest major main still starts the
 * cluster on, so an install whose data dir a major bump has not pg_upgraded yet
 * can come up and be upgraded (research/2026-11-30-global-postgres-major-upgrade.md
 * §3). An npm alias of `@embedded-postgres` held below the major after it, in
 * lockstep with `pg-client-previous` (`postgres-release-previous`).
 *
 * The cluster's start runs it for a cluster one major behind PG_MAJOR (its
 * data not upgraded yet), as a daemon of its own holder, so its last good
 * install never mixes with the current major's. PG_MAJOR is 18 and no install
 * is older, so the alias resolves to 18 like `postgres-binaries` — the honest
 * "oldest major main starts" today — and no cluster reaches it. It stays on 18
 * when PG_MAJOR moves to 19, which is when a not-yet-upgraded cluster starts
 * on it.
 */
export const postgresBinariesPrevious = defineDep({
  id: "postgres-binaries-previous",
  owner: "database/embedded/binaries",
  description:
    "The previous Postgres major's server binaries, for a cluster not yet upgraded to the major main runs, copied out of main's checkout",
  sizeHint: "≈330 MB",
  source: npmPackageCopy({
    workspace: "plugins/database/plugins/embedded",
    package: previousServerPackage,
    admission: {
      none: "the cluster's start on a not-yet-upgraded data dir waits on it (a file copy), and that start must never queue behind the background lane it unblocks",
    },
  }),
  daemon: {
    holder: "machine-postgres-previous",
    appliesAt:
      "the next full restart of a cluster one major behind (a reattach keeps the running postmaster)",
  },
});

export default [postgresBinaries, postgresBinariesPrevious];
