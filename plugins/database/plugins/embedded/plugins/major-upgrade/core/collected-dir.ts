import { defineCollectedDir } from "@plugins/framework/plugins/tooling/plugins/collected-dir/core";

// Marks `pg-upgrade-fixup` as a collected dir: codegen scans core files for this
// marker and emits `pg-upgrade-fixup.generated.ts`, registering every plugin's
// `pg-upgrade-fixup/index.ts` (default export: one `defineMajorUpgradeFixup` or
// an array of them). Auto-discovered — a plugin adding a fixup needs no edit
// here, and the upgrader names no contributor.
//
// Not re-exported from the `core` barrel: `declaredFixups()` (`machine/`) is
// the one reader.
export const pgUpgradeFixupCollectedDir =
  defineCollectedDir("pg-upgrade-fixup");
