import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";

// The fixture itself is test code: `createTestDb` is published from
// `./testing` (`@plugins/database/plugins/db-test-fixture/server/testing`),
// which only tests and checks may import. The lease is published here for the
// pool sweep, which must take a member's lease before dropping it.
export { tryLeaseTestPoolDb } from "./internal/lease";
export type { TestPoolLease } from "./internal/lease";

export default {
  description: "Shared throwaway-database fixture for DB-backed test suites.",
} satisfies ServerPluginDefinition;
