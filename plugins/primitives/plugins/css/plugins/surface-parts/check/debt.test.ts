import { describe, expect, test } from "bun:test";
import type { ResolvedExemption } from "@plugins/framework/plugins/tooling/plugins/exempt/core";
import { addedExemptions, heldExemptions } from "./debt";
import { manifestsAbove } from "./debt-only-shrinks";

const RULE = "surface-parts/no-spacing-in-feature";

function debt(plugin: string, path = "."): ResolvedExemption {
  return {
    kind: "debt",
    task: "task-1",
    rule: RULE,
    plugin,
    manifest: `plugins/${plugin}/exempt/index.ts`,
    path,
    target: path === "." ? `plugins/${plugin}` : `plugins/${plugin}/${path}`,
    reason: "r",
  };
}

describe("the spacing rules' ratchet", () => {
  test("holds debt and sanctioned entries of its rules, not local parts", () => {
    const other: ResolvedExemption = { ...debt("a"), rule: "x/y" };
    const { task: _task, ...held } = debt("c") as ResolvedExemption & {
      task: string;
    };
    const sanctioned: ResolvedExemption = { ...held, kind: "sanctioned" };
    const part: ResolvedExemption = {
      ...held,
      kind: "local-part",
      part: "Block",
      path: "web/block.tsx",
      target: `${held.target}/web/block.tsx`,
    };
    expect(
      heldExemptions([debt("a"), other, sanctioned, part], new Set([RULE])),
    ).toEqual([debt("a"), sanctioned]);
  });

  test("an entry the base has is not added; a new plugin is", () => {
    const base = [debt("a"), debt("b")];
    expect(addedExemptions([debt("a")], base)).toEqual([]);
    expect(addedExemptions([debt("a"), debt("c")], base)).toEqual([debt("c")]);
  });

  test("an entry may be narrowed or moved into a child, never widened", () => {
    const base = [debt("a")];
    // Narrowed in place, and moved into a child plugin's own manifest.
    expect(addedExemptions([debt("a", "web/old")], base)).toEqual([]);
    expect(addedExemptions([debt("a/plugins/child")], base)).toEqual([]);
    // Widened: a child's entry replaced by its parent's.
    expect(addedExemptions([debt("a")], [debt("a/plugins/child")])).toEqual([
      debt("a"),
    ]);
    // Another rule's entry on the same directory covers nothing.
    expect(
      addedExemptions([debt("a")], [{ ...debt("a"), rule: "x/y" }]),
    ).toEqual([debt("a")]);
  });
});

describe("manifestsAbove", () => {
  test("names the manifest of every plugin a path is in or under", () => {
    const child = debt("a/plugins/b", "web/x.tsx");
    expect(manifestsAbove(child.target)).toEqual([
      debt("a").manifest,
      child.manifest,
    ]);
    expect(manifestsAbove(debt("a").target)).toEqual([debt("a").manifest]);
  });

  test("holds a local part of the rail rule: a local part is no way to a rail class", () => {
    const railPart: ResolvedExemption = {
      ...debt("a"),
      rule: "rail/no-rail-in-feature",
      kind: "local-part",
      part: "Strip",
    };
    expect(
      heldExemptions([railPart], new Set(["rail/no-rail-in-feature"])),
    ).toEqual([railPart]);
  });
});
