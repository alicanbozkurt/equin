import type {
  Check,
  CheckContext,
} from "@plugins/framework/plugins/tooling/core";
import { parseBunLock } from "@plugins/infra/plugins/deps/plugins/npm/plugins/lock-closure/core";
import { PG_MAJOR } from "../shared";

const SERVER_SCOPE = "@embedded-postgres/";

/**
 * The server release the lock names is the declared major (`PG_MAJOR`), the
 * major the cluster's start runs. A major moving in `bun.lock` — the npm updater rewrites
 * a range across a major — would pin binaries the cluster's start refuses
 * (its data dir only opens with the major that wrote it); failing here makes
 * that a decision at the upgrade, not a cluster that does not come back at its
 * next restart. A major upgrade is a deliberate migration (pg_upgrade), done
 * with `PG_MAJOR` and the binaries moving together.
 *
 * An npm alias of the package (`embedded-postgres-previous-<platform>`, the
 * `postgres-binaries-previous` dependency: the lock keys it by its alias, its
 * ident by the package) carries the previous major main still starts a
 * not-yet-upgraded cluster on: `PG_MAJOR − 1`, or `PG_MAJOR` while no install
 * is older (before the first bump).
 */
const serverMajor: Check = {
  id: "embedded:server-major",
  description:
    "every @embedded-postgres package bun.lock resolves is PostgreSQL PG_MAJOR, the cluster's major (its data dir's name); an npm alias of one (the previous-major binaries) is PG_MAJOR − 1 or PG_MAJOR",
  async run(ctx: CheckContext) {
    const text = await (await ctx.repo()).read("bun.lock");
    if (text === null) {
      return {
        ok: false,
        message: "bun.lock is not a file of the working tree",
      };
    }
    const problems: string[] = [];
    let seen = 0;
    for (const [key, entry] of Object.entries(parseBunLock(text).packages)) {
      const spec = entry[0];
      if (typeof spec !== "string" || !spec.startsWith(SERVER_SCOPE)) continue;
      const at = spec.lastIndexOf("@");
      const major = Number(spec.slice(at + 1).split(".")[0]);
      // The lock keys a package by its own name (a nested copy by
      // `<dependent>/<name>`), and an alias by the alias.
      const aliased = !key.endsWith(spec.slice(0, at));
      if (aliased) {
        if (major !== PG_MAJOR && major !== PG_MAJOR - 1) {
          problems.push(
            `${key} (an alias of ${spec}) is PostgreSQL ${major}: the previous-major binaries must be PostgreSQL ${PG_MAJOR - 1} or ${PG_MAJOR}`,
          );
        }
        continue;
      }
      seen++;
      if (major !== PG_MAJOR) {
        problems.push(
          `${key} resolves to ${spec}: PostgreSQL ${major}, but the cluster is PostgreSQL ${PG_MAJOR}`,
        );
      }
    }
    if (seen === 0) {
      return {
        ok: false,
        message: `bun.lock resolves no ${SERVER_SCOPE}* package: the embedded cluster has no server binaries`,
      };
    }
    return problems.length === 0
      ? { ok: true }
      : {
          ok: false,
          message: problems.join("\n"),
          hint:
            `A major-version upgrade migrates the cluster's data (pg_upgrade from the cluster's data-pg${PG_MAJOR} into a new data-pg<major>, then the cluster pointer postgres/current moved to it), which nothing runs on its own. ` +
            `Keep @embedded-postgres on ${PG_MAJOR} (a hold below the next major in plugins/database/plugins/embedded/package.json's dependencyPolicy), or plan the upgrade with the user.`,
        };
  },
};

export default [serverMajor];
