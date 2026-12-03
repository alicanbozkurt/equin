import { describe, expect, it } from "bun:test";
import type { Contribution } from "@plugins/framework/plugins/web-sdk/core";
import type { ReorderTree } from "@plugins/fields/plugins/reorder-tree/core";
import { applyTree } from "./sorting";
import { moveItemInTree } from "./move-item";

const c = (key: string): Contribution => {
  const [pluginId, id] = key.split(":");
  return { _pluginId: pluginId, id } as unknown as Contribution;
};

function move(
  tree: ReorderTree,
  live: string[],
  key: string,
  target: string,
  zone: "before" | "after",
) {
  const contributions = live.map(c);
  return moveItemInTree(
    tree,
    applyTree(contributions, tree),
    key,
    target,
    zone,
  );
}

describe("moveItemInTree", () => {
  it("moves an item before or after another", () => {
    const tree = ["p:a", "p:b", "p:c"];
    const live = ["p:a", "p:b", "p:c"];
    expect(move(tree, live, "p:c", "p:a", "before")).toEqual([
      "p:c",
      "p:a",
      "p:b",
    ]);
    expect(move(tree, live, "p:a", "p:b", "after")).toEqual([
      "p:b",
      "p:a",
      "p:c",
    ]);
  });

  it("keeps spacers, hidden items and the moved node's form", () => {
    const tree: ReorderTree = [
      { item: "p:a" },
      { type: "spacer", id: "s" },
      "p:b",
      { item: "p:h", hidden: true },
    ];
    expect(move(tree, ["p:a", "p:b", "p:h"], "p:a", "p:b", "after")).toEqual([
      { type: "spacer", id: "s" },
      "p:b",
      { item: "p:a" },
      { item: "p:h", hidden: true },
    ]);
  });

  it("places items the tree never named, in drawn order, before moving", () => {
    const tree = ["p:a", "p:b"];
    // p:c and p:d are drawn after p:b (natural-order tail).
    expect(
      move(tree, ["p:d", "p:a", "p:c", "p:b"], "p:c", "p:a", "before"),
    ).toEqual(["p:c", "p:a", "p:b", "p:d"]);
    expect(move(tree, ["p:a", "p:b", "p:c"], "p:a", "p:c", "after")).toEqual([
      "p:b",
      "p:c",
      "p:a",
    ]);
  });

  it("moves into and out of a container at the target's level", () => {
    const tree: ReorderTree = [
      "p:a",
      { type: "header", id: "g", label: "G", items: ["p:b", "p:c"] },
    ];
    const live = ["p:a", "p:b", "p:c"];
    expect(move(tree, live, "p:a", "p:c", "before")).toEqual([
      { type: "header", id: "g", label: "G", items: ["p:b", "p:a", "p:c"] },
    ]);
    expect(move(tree, live, "p:b", "p:a", "before")).toEqual([
      "p:b",
      "p:a",
      { type: "header", id: "g", label: "G", items: ["p:c"] },
    ]);
  });

  it("throws for an item the slot does not have", () => {
    expect(() => move(["p:a"], ["p:a"], "p:x", "p:a", "before")).toThrow(
      /"p:x" is not an item/,
    );
    expect(() => move(["p:a"], ["p:a"], "p:a", "p:x", "before")).toThrow(
      /target "p:x"/,
    );
  });
});
