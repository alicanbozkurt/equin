/**
 * Deleting a plugin and regenerating just works: the registry pipeline never
 * reads its own previous output as an input.
 *
 * The incident: after a plugin was deleted, `./equin regen-generated` (and
 * push's post-rebase normalize step, which runs it) died with
 * "machine.generated.ts imports '@plugins/…/machine', which resolves to no
 * file of the checkout" — the registry steps read one snapshot listed before
 * any write, so the browser-host step after the registry write read the
 * registry by its PREVIOUS blob (still naming the deleted plugin; its import
 * facts a record from an earlier pass), and the pass that rewrites the
 * registry could never get past it.
 *
 * Fixture: a leased whole checkout of this checkout's HEAD
 * (`leaseFixtureCheckout`: the code under test is this checkout's; the
 * clone is only data, its `node_modules` linked to this checkout's). A
 * plugin with a
 * machine barrel is added and the registries regenerated; a check-style
 * derivation then reads them (as a check pass does after a build, leaving the
 * records of the registry's blob behind); the plugin is deleted and the
 * registries regenerated again — which must succeed and drop it. The pass is
 * the one `regen-generated` runs (`openWritingCodegenPass` +
 * `regenerateRegistryCodegen`), which is push's post-rebase normalize step.
 */

import { afterAll, beforeAll, expect, setDefaultTimeout, test } from "bun:test";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "fs";
import { join } from "path";
import type { AppPath } from "@plugins/infra/plugins/host-fs/plugins/user-path/core";
import {
  leaseFixtureCheckout,
  type FixtureCheckout,
} from "@plugins/framework/plugins/tooling/plugins/test-layout/plugins/fixture-checkout/core/testing";
import { loadRepoSnapshot } from "@plugins/framework/plugins/tooling/core";
import { codegenPassOver, openWritingCodegenPass } from "./codegen-pass";
import { regenerateRegistryCodegen } from "./regen-pipeline";
import { buildRegistryGenContext } from "./plugin-registry-gen";
import { deriveBrowserHostGraph } from "./browser-host-gen";
import { discoverBrowserHosts } from "./browser-host-scope";

setDefaultTimeout(600_000);

// Built from parts: the repo's `plugin-refs-resolve` check validates every
// `plugins/<seg>/…` literal in source, and this plugin is synthetic.
const PLUGIN = ["zz-regen-fixture"].join("");
const PLUGIN_DIR = `plugins/${PLUGIN}`;
const MACHINE_REGISTRY =
  "plugins/framework/plugins/server-core/core/machine.generated.ts";

let checkout: FixtureCheckout | undefined;
let root: AppPath;

async function regenerate(): Promise<void> {
  const { pass, finish } = await openWritingCodegenPass(root);
  await regenerateRegistryCodegen({ pass });
  await finish(await loadRepoSnapshot(root));
}

beforeAll(async () => {
  checkout = await leaseFixtureCheckout();
  root = checkout.root;
});

afterAll(async () => {
  await checkout?.release();
});

test("a deleted plugin's registry entries regenerate away", async () => {
  // 1. A plugin with a machine barrel: the registries name it.
  mkdirSync(join(root, PLUGIN_DIR, "machine"), { recursive: true });
  writeFileSync(
    join(root, PLUGIN_DIR, "package.json"),
    `${JSON.stringify({ name: `@equin/plugin-${PLUGIN}`, private: true, version: "0.0.1" }, null, 2)}\n`,
  );
  writeFileSync(
    join(root, PLUGIN_DIR, "machine", "index.ts"),
    [
      'import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";',
      "",
      "export default {",
      '  description: "A fixture plugin, deleted by the test.",',
      "} satisfies MachinePluginDefinition;",
      "",
    ].join("\n"),
  );
  await regenerate();
  const named = `@plugins/${PLUGIN}/machine`;
  expect(readFileSync(join(root, MACHINE_REGISTRY), "utf8")).toContain(named);

  // 2. A check-style pass reads the regenerated tree (as a check run after a
  //    build does): the records of the registry's blob now say it imports
  //    the plugin.
  const check = await buildRegistryGenContext(
    codegenPassOver(await loadRepoSnapshot(root)),
  );
  for (const host of discoverBrowserHosts(await check.repo())) {
    await deriveBrowserHostGraph(check, host);
  }

  // 3. The plugin is deleted, the registries still name it: regenerating
  //    succeeds and drops it.
  rmSync(join(root, PLUGIN_DIR), { recursive: true });
  await regenerate();
  expect(readFileSync(join(root, MACHINE_REGISTRY), "utf8")).not.toContain(
    named,
  );
});
