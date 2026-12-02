import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { RepoFiles } from "@plugins/framework/plugins/tooling/core";
import {
  hostInputsHash,
  hostInputsHasher,
  hostPluginPathsOf,
  matchHostRecord,
  planBrowserHosts,
  type HostInputs,
  type HostInputsRecord,
} from "./browser-hosts";
import {
  asAppPath,
  type AppPath,
} from "@plugins/infra/plugins/host-fs/plugins/user-path/core";

describe("hostInputsHash", () => {
  let root: AppPath;
  beforeEach(() => {
    root = asAppPath(mkdtempSync(join(tmpdir(), "browser-host-inputs-")));
    writeFileSync(join(root, "bun.lock"), "lock");
    mkdirSync(join(root, "src"));
    writeFileSync(join(root, "src/host.ts"), "host");
    mkdirSync(join(root, "config/a"), { recursive: true });
    writeFileSync(join(root, "config/a/x.origin.jsonc"), "{}");
  });
  afterEach(() => rmSync(root, { recursive: true, force: true }));

  const inputs = { files: ["src/host.ts"], globRoots: ["config"] };

  test("a new file in a new subdirectory of a glob root re-addresses the host", () => {
    const before = hostInputsHash(root, inputs, "id");
    mkdirSync(join(root, "config/new"));
    writeFileSync(join(root, "config/new/y.origin.jsonc"), "{}");
    expect(hostInputsHash(root, inputs, "id")).not.toBe(before);
  });

  test("without the glob root the same tree hashes the same", () => {
    const flat = { files: inputs.files, globRoots: [] };
    const before = hostInputsHash(root, flat, "id");
    mkdirSync(join(root, "config/new"));
    expect(hostInputsHash(root, flat, "id")).toBe(before);
  });

  test("a recorded file that is gone is no address", () => {
    rmSync(join(root, "src/host.ts"));
    expect(hostInputsHash(root, inputs, "id")).toBeNull();
  });
});

describe("matchHostRecord", () => {
  // Two checkouts of the same repo whose host graphs differ in one file.
  let a: AppPath;
  let b: AppPath;
  const write = (root: AppPath, rel: string, body: string) => {
    mkdirSync(join(root, rel, ".."), { recursive: true });
    writeFileSync(join(root, rel), body);
  };
  beforeEach(() => {
    a = asAppPath(mkdtempSync(join(tmpdir(), "browser-host-a-")));
    b = asAppPath(mkdtempSync(join(tmpdir(), "browser-host-b-")));
    for (const root of [a, b]) {
      write(root, "bun.lock", "lock");
      write(root, "src/host.ts", "host");
    }
    write(a, "src/server.ts", "server v1");
    write(b, "src/server.ts", "server v2");
    write(b, "src/extra.ts", "only b loads this");
  });
  afterEach(() => {
    rmSync(a, { recursive: true, force: true });
    rmSync(b, { recursive: true, force: true });
  });

  const record = (root: AppPath, inputs: HostInputs): HostInputsRecord => ({
    ...inputs,
    inputsHash: hostInputsHash(root, inputs, "id")!,
  });
  const builtInA = (): HostInputsRecord =>
    record(a, { files: ["src/host.ts", "src/server.ts"], globRoots: [] });
  const builtInB = (): HostInputsRecord =>
    record(b, {
      files: ["src/extra.ts", "src/host.ts", "src/server.ts"],
      globRoots: [],
    });

  test("each checkout finds its own build, whichever was recorded last", () => {
    const ra = builtInA();
    const rb = builtInB();
    for (const order of [
      [ra, rb],
      [rb, ra],
    ]) {
      expect(matchHostRecord(order, hostInputsHasher(a, "id"))).toBe(ra);
      expect(matchHostRecord(order, hostInputsHasher(b, "id"))).toBe(rb);
    }
  });

  test("a checkout no stored build describes matches none (it builds)", () => {
    const rb = builtInB();
    expect(matchHostRecord([rb], hostInputsHasher(a, "id"))).toBeNull();
  });

  test("an edit to a loaded file unmatches the record", () => {
    const ra = builtInA();
    write(a, "src/server.ts", "server v1, edited");
    expect(matchHostRecord([ra], hostInputsHasher(a, "id"))).toBeNull();
  });

  test("another builder identity matches nothing", () => {
    const ra = builtInA();
    expect(matchHostRecord([ra], hostInputsHasher(a, "other"))).toBeNull();
  });
});

describe("planBrowserHosts", () => {
  const HOST = "apps/plugins/site/plugins/demo";
  const edges = (dynamicImports: string[], staticImports: string[] = []) => ({
    staticImportsByFile: { "index.js": staticImports },
    dynamicImports,
  });
  const filesOf = (paths: string[]) =>
    ({ has: (p: string) => paths.includes(p) }) as unknown as RepoFiles;

  test("the hosts are the ones the page's edges import, static or dynamic", () => {
    expect(
      hostPluginPathsOf([
        edges([`@browser-host/${HOST}`, "@plugins/x/core"]),
        edges([], ["@browser-host/b/plugins/c", "react"]),
        edges([`@browser-host/${HOST}`]),
      ]),
    ).toEqual([HOST, "b/plugins/c"]);
  });

  // agent-manager-demo (2026-12-02): a host's `core/` reached through a
  // module no web entry lists (an exhibit the exhibits registry planned) got
  // no map entry, because hosts were planned from the fleet's web plugins.
  test("a host imported by any page artifact is planned, whatever the fleet lists", () => {
    const plans = planBrowserHosts({
      root: asAppPath(tmpdir()),
      files: filesOf([`plugins/${HOST}/bin/browser-host.ts`]),
      pageEdges: [edges([`@browser-host/${HOST}`])],
      identityHash: "id",
      records: () => [],
    });
    expect(plans.map((p) => [p.specifier, p.needsBuild])).toEqual([
      [`@browser-host/${HOST}`, true],
    ]);
  });

  test("an imported host without a bin/browser-host.ts throws", () => {
    expect(() =>
      planBrowserHosts({
        root: asAppPath(tmpdir()),
        files: filesOf([]),
        pageEdges: [edges([`@browser-host/${HOST}`])],
        identityHash: "id",
        records: () => [],
      }),
    ).toThrow(/does not exist/);
  });

  test("no page import, no host", () => {
    expect(
      planBrowserHosts({
        root: asAppPath(tmpdir()),
        files: filesOf([`plugins/${HOST}/bin/browser-host.ts`]),
        pageEdges: [edges(["@plugins/x/core"])],
        identityHash: "id",
        records: () => [],
      }),
    ).toEqual([]);
  });
});
