import { defineDataDir } from "@plugins/infra/plugins/paths/core";

/**
 * The fixture checkouts tests lease (`../core/testing`): per source repo, a
 * few persistent `git clone --shared` clones (`<repo key>-<slot>/`) beside
 * the lock file each is leased by (`<repo key>-<slot>.lock`). A lease resets
 * its clone to the caller's HEAD, so whatever a test left behind is undone by
 * the next one. Deleting the directory costs the next lease one full clone.
 */
export const fixtureCheckoutsDir = defineDataDir({
  kind: "cache",
  name: "test-fixture-checkouts",
  owner: "framework/tooling/test-layout/fixture-checkout",
  description:
    "Persistent whole-repo clones tests lease (reset to the caller's HEAD per lease) instead of cloning the tree into a temp dir per run",
  reclaim: { kind: "safe" },
});

export default [fixtureCheckoutsDir];
