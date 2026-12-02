import type { DerivedLayer } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import { claudeSpendHoursView } from "../internal/views";

/**
 * The priced view (`claude_spend_hours_v`) as a test database's derived
 * layer: `createMigratedTestDb({ derived: spendHoursLayer })`. A derived view
 * is rebuilt by the boot layer, which installs it here too; the pooled member
 * keeps it across leases.
 */
export const spendHoursLayer: DerivedLayer = {
  views: [{ view: claudeSpendHoursView }],
};
