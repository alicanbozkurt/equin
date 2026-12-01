import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";

export { pgClientBin, PgClientToolMissingError } from "./internal/bin";
export type { PgClientTool } from "../core";

export default {
  description:
    "Postgres client tools (pg_dump, pg_restore, psql, pg_upgrade, …) built from the same release as the embedded server: pgClientBin resolves the vendored binary, never the PATH.",
} satisfies ServerPluginDefinition;
