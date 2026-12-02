import { describe, expect, test } from "bun:test";
import type { SlotMeta } from "@plugins/framework/plugins/slot-declaration/core";
import {
  layoutFileOf,
  layoutNodeViolations,
  registeredNodeTypes,
} from "./layout-nodes";

const meta = (layoutNodes: boolean): SlotMeta => ({
  kind: "render",
  reorderable: true,
  layoutNodes,
});
const KNOWN = new Set(["divider", "overflow", "spacer", "header"]);

describe("reorder:layout-nodes", () => {
  test("a clean layout passes, items-only or not", () => {
    expect(
      layoutNodeViolations(
        { id: "a.b", meta: meta(false) },
        "f",
        ["x:a", { item: "x:b", hidden: true }],
        KNOWN,
      ),
    ).toEqual([]);
    expect(
      layoutNodeViolations(
        { id: "a.b", meta: meta(true) },
        "f",
        [
          "x:a",
          {
            type: "overflow",
            id: "more",
            items: ["x:b", { type: "divider", id: "d" }],
          },
        ],
        KNOWN,
      ),
    ).toEqual([]);
  });

  test("a node in an items-only slot fails, nested ones too", () => {
    const out = layoutNodeViolations(
      { id: "a.b", meta: meta(false) },
      "config/a/b.jsonc",
      [
        "x:a",
        { type: "spacer", id: "s" },
        { type: "header", items: [{ type: "divider" }] },
      ],
      KNOWN,
    );
    expect(out).toHaveLength(3);
    expect(out[0]).toContain('a "spacer" node in a.b');
  });

  test("a node of an unknown type fails", () => {
    expect(
      layoutNodeViolations(
        { id: "a.b", meta: meta(true) },
        "f",
        [{ type: "mystery" }],
        KNOWN,
      ),
    ).toEqual([expect.stringContaining('type "mystery"')]);
  });

  test("reads the node types from the catalog, loudly when there are none", () => {
    const entries = [
      {
        list: "reorder.node-types.node-type",
        plugin: "p",
        fact: { nodeType: { type: "spacer" } },
      },
      { list: "other", plugin: "p", fact: {} },
    ];
    expect([...registeredNodeTypes(JSON.stringify(entries))]).toEqual([
      "spacer",
    ]);
    expect(() => registeredNodeTypes("[]")).toThrow(
      /no reorder.node-types.node-type entry/,
    );
  });

  test("a layout file sits under its declaring plugin, named by its key", () => {
    expect(layoutFileOf({ plugin: "shell.health-report", key: "row" })).toBe(
      "config/shell/health-report/row.jsonc",
    );
  });
});
