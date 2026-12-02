import { createHash } from "node:crypto";
import type { NodePgDatabase } from "drizzle-orm/node-postgres";
import type { TestDbLayer } from "@plugins/database/plugins/db-test-fixture/server/testing";
import type { TableLayoutRequirement } from "@plugins/framework/plugins/server-core/core";
import {
  createResourceRuntime,
  type ResourceRuntime,
} from "@plugins/network/plugins/live/plugins/resource-runtime/core";
import { defineSourceSet } from "@plugins/packages/plugins/source-digest/core";
import { rebuildTriggers } from "../internal/triggers";

// The install's code: this module's closure is `rebuildTriggers`' (the
// trigger DDL, the layout resolution, db-triggers' installer).
const feedLayerCode = defineSourceSet(
  "the change feed's trigger install a test database's layer is built by",
);
feedLayerCode.include(import.meta);

/** What decides the feed's triggers on a suite's database. */
export interface ChangeFeedLayerOptions {
  /** The routed tables' layouts (`routedRequirements`, or a runtime's `routedTableRequirements()`). */
  readonly requirements: readonly TableLayoutRequirement[];
  /** Trigger-maintained rollups the feed skips (their sources carry the routes). */
  readonly feedExempt?: readonly string[];
  /** Tables opted out of the feed (`ExcludeFromChangeFeed`). */
  readonly optedOut?: readonly string[];
  /** Tables fed by an in-process change producer instead. */
  readonly produced?: readonly string[];
}

/**
 * The change feed's triggers as a test-database layer: `rebuildTriggers`
 * itself, over every public table the layers before it left, with the routed
 * layouts given. Keyed by the requirements, the exclusions and the install's
 * code, so a member built for other routes is never reused for these.
 *
 * Put it LAST in `createMigratedTestDb({ layers })`: it feeds the tables that
 * exist when it is built, so a table a later layer creates would go unfed.
 * Installed inside a suite instead, the triggers changed its member's schema
 * and its next lease replayed every migration (task-1796191297-492o5k).
 */
export function changeFeedLayer(options: ChangeFeedLayerOptions): TestDbLayer {
  const sorted = (xs: readonly string[] | undefined) => [...(xs ?? [])].sort();
  const exclusions = {
    feedExempt: sorted(options.feedExempt),
    optedOut: sorted(options.optedOut),
    produced: sorted(options.produced),
  };
  // `tableLayoutRequirements` sorts tables and columns, so equal routes spell
  // one digest.
  const digest = createHash("sha256")
    .update(JSON.stringify({ requirements: options.requirements, exclusions }))
    .digest("hex")
    .slice(0, 16);
  return {
    id: "change-feed.triggers",
    digest,
    code: feedLayerCode,
    build: async ({ db }) => {
      await rebuildTriggers(
        db,
        {
          feedExempt: new Set(exclusions.feedExempt),
          optedOut: new Set(exclusions.optedOut),
          produced: new Set(exclusions.produced),
        },
        options.requirements,
      );
    },
  };
}

/**
 * The routed layouts a suite's registrations need, read before it has a
 * database: `register` runs on a scratch runtime with a db that throws on any
 * use (a compiled entry only queries it when a loader runs). The suite then
 * runs the same `register` on its own runtime with the leased database — so
 * the routes the layer was keyed by are the routes it serves.
 */
export function routedRequirements(
  register: (runtime: ResourceRuntime, db: NodePgDatabase) => void,
): TableLayoutRequirement[] {
  const runtime = createResourceRuntime();
  register(runtime, unqueryableDb());
  return runtime.routedTableRequirements();
}

function unqueryableDb(): NodePgDatabase {
  return new Proxy({} as NodePgDatabase, {
    get(_target, prop) {
      throw new Error(
        `routedRequirements: a registration used its db (.${String(prop)}) while only its routes were being read. ` +
          `Compile against the db and query it from loaders only.`,
      );
    },
  });
}
