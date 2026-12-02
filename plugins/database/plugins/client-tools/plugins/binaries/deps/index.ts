import type { DepTarget } from "@plugins/infra/plugins/deps/deps";
import { defineDep } from "@plugins/infra/plugins/deps/deps";
import { npmPackageCopy } from "@plugins/infra/plugins/deps/plugins/package-copy/deps";

/**
 * `pg-client-previous-<platform>`: the npm alias
 * (`npm:@equin/pg-client-<platform>@…`, `database/client-tools`' package.json)
 * carrying this target's previous-major client tools.
 */
function previousClientPackage(target: DepTarget): string {
  const tags: Record<string, Record<string, string>> = {
    darwin: { arm64: "darwin-arm64", x64: "darwin-x64" },
    linux: { arm64: "linux-arm64", x64: "linux-x64" },
  };
  const tag = tags[target.platform]?.[target.arch];
  if (tag === undefined) {
    throw new Error(
      `pg-client: no client-tools build for ${target.platform}/${target.arch}`,
    );
  }
  return `pg-client-previous-${tag}`;
}

/**
 * The previous Postgres major's client tools — `pg_controldata` reads a data
 * dir's major and state before it is pg_upgraded, and pg_upgrade runs the old
 * major's `pg_resetwal`; only tools of that major can (research/2026-11-30-global-postgres-major-upgrade.md §3). An npm
 * alias of `@equin/pg-client` held below the major after it, in lockstep with
 * `postgres-binaries-previous` (`postgres-release-previous`), copied out of the
 * checkout so a `bun install` mid-upgrade cannot replace it.
 *
 * Declared ahead of its use: PG_MAJOR is 18 and no install is older, so the
 * alias resolves to 18 like `@equin/pg-client` and nothing ensures it yet;
 * it is on ^18.7.1, the first build that ships the pg_upgrade tool set. It
 * stays on 18 when PG_MAJOR moves to 19, which is when the upgrader runs it.
 */
export const pgClientPrevious = defineDep({
  id: "pg-client-previous",
  owner: "database/client-tools/binaries",
  description:
    "The previous Postgres major's client tools (pg_controldata, pg_resetwal), for a cluster not yet upgraded to the major main runs, copied out of main's checkout",
  sizeHint: "≈1 MB",
  source: npmPackageCopy({
    workspace: "plugins/database/plugins/client-tools",
    package: previousClientPackage,
  }),
});

export default [pgClientPrevious];
