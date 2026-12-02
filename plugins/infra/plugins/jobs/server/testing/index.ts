// Installs graphile-worker's queue schema into a throwaway test database, which
// the fork-based worktree databases exclude — so a suite that enqueues a job
// can run against one.
export { installQueueSchema } from "../internal/queue-schema";
// The same install as a layer of a pooled test database's baseline
// (`createMigratedTestDb({ layers: [queueSchemaLayer] })`), so the suite
// leaves its member's schema as it found it.
export { queueSchemaLayer } from "./queue-schema-layer";

// A headless suite whose code enqueues a plugin's job registers it the way a
// booted host does: from that plugin's `register` list.
export { registerPluginJobs } from "./register-plugin-jobs";
