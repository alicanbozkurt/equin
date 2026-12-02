import type { DerivedLayer } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import { taskClusterTriggers } from "../internal/cluster-triggers";
import { tasksCoreDerivedUpdatedAt } from "../internal/tables";
import { TASK_ROLLUPS } from "../internal/task-rollups";
import {
  attempts,
  conversations,
  taskBlocking,
  tasks,
} from "../internal/views";

// This plugin's derived layer — the two attempt rollups, the four views and
// the cluster triggers — as the declarations its server barrel contributes,
// for a test database: `createMigratedTestDb({ derived: taskDerivedLayer })`.
// The boot schema layer installs them (the SQL under test is what a backend
// installs), and the pooled member keeps them across leases: a suite that
// installed them itself changed its member's schema, so every next lease
// replayed every migration.
//
// For suites outside this plugin that drive tasks-core writes on a test
// database too — a status batch reads `tasks_v`, and `createAttempt` /
// `insertConversation` read `attempts_v` / `conversations_v` back.
export const taskDerivedLayer: DerivedLayer = {
  // Every edge write unions its clusters, as at boot.
  triggers: [taskClusterTriggers],
  // attempts_v LEFT JOINs the two trigger-maintained rollups.
  derivedTables: TASK_ROLLUPS,
  views: [
    { view: attempts },
    { view: conversations },
    { view: taskBlocking, dependsOn: ["attempts_v"] },
    { view: tasks, dependsOn: ["task_blocking_v"] },
  ],
};

// The derived `updated_at` triggers of this plugin's entities, as a backend
// installs them at boot: a write a row field does not read can still move
// `updatedAt` (a task's description).
export const taskUpdatedAtLayer: DerivedLayer = {
  updatedAtSpecs: Object.values(tasksCoreDerivedUpdatedAt).filter(
    (spec) => spec !== undefined,
  ),
};
