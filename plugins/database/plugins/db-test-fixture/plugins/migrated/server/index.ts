import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";

// Test code only: `createMigratedTestDb` is published from `./testing`. A child
// of db-test-fixture rather than part of `migrations`: the fixture imports
// `database`, which imports `migrations`, so migrations importing the fixture
// would close a cycle.

export default {
  description:
    "createMigratedTestDb: a leased test database holding every migration (the real schema), reused across suites with only its rows cleared while its schema is untouched.",
} satisfies ServerPluginDefinition;
