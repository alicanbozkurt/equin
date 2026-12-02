import { describe, expect, it, vi } from "vitest";
import { renderHook } from "@testing-library/react";
import type { Contribution } from "@plugins/framework/plugins/web-sdk/core";
import type { SlotHandle } from "@plugins/framework/plugins/slot-declaration/core";
import type { ConfigDescriptor } from "@plugins/config_v2/core";
import type { SlotLayoutEntry } from "@plugins/primitives/plugins/slot-render/web";
import { useLayoutOrder } from "../internal/use-layout-order";

/**
 * `useLayoutOrder` (what `useSlotLayout` reads) is a read: each arm of the
 * slot's config read comes through as the same arm of the layout — never the
 * raw contributions standing in for a layout that is not known yet. Its answer
 * is the layout as a tree: items, and nodes with their members and roles.
 */

const refetch = () => Promise.resolve();
// Hoisted with the mock: one registry, the same identity on every render.
const NODE_TYPES = vi.hoisted(() => {
  const leaf = (type: string) => ({
    type,
    container: false,
    schema: { safeParse: (v: unknown) => ({ success: true, data: v }) },
    render: (p: { id?: string }) => `${type}:${p.id}`,
  });
  return new Map<string, unknown>([
    [
      "overflow",
      {
        type: "overflow",
        container: true,
        overflow: true,
        schema: { safeParse: (v: unknown) => ({ success: true, data: v }) },
        render: (p: { children?: unknown }) => ({ menu: p.children }),
      },
    ],
    [
      "header",
      {
        type: "header",
        container: true,
        schema: { safeParse: (v: unknown) => ({ success: true, data: v }) },
        render: (p: {
          payload: { collapsed?: boolean };
          children?: unknown;
        }) => ({ header: p.children ?? null }),
      },
    ],
    ["divider", leaf("divider")],
  ]);
});
const error = new Error("boom");
type Doc = { items?: unknown[] };
let config:
  | { status: "loading"; refetch: typeof refetch }
  | { status: "ready"; data: Doc; refetch: typeof refetch }
  | { status: "error"; error: Error; stale?: Doc; refetch: typeof refetch } = {
  status: "loading",
  refetch,
};

vi.mock("@plugins/config_v2/web", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useConfigResult: () => config,
  useSetConfig: () => () => {},
}));

vi.mock("@plugins/reorder/plugins/node-types/web", async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useReorderNodeTypes: () => NODE_TYPES,
}));

vi.mock("../internal/descriptors", () => ({
  reorderDescriptors: new Map([["test.slot", {} as ConfigDescriptor]]),
}));

const slot = { id: "test.slot" } as unknown as SlotHandle;
const contributions = ["a", "b", "c"].map(
  (id) => ({ _pluginId: "test.plugin", id }) as unknown as Contribution,
);
const LAYOUT = [
  "test.plugin:c",
  { item: "test.plugin:b", hidden: true },
  "test.plugin:a",
];

/** The tree, spelled: an item by its id, a node as `type#key[members]`. */
function shapeOf(
  list: readonly SlotLayoutEntry<Contribution>[] | undefined,
): unknown[] {
  return (list ?? []).map((e) =>
    e.kind === "item"
      ? (e.contribution as unknown as { id: string }).id
      : {
          node: e.key,
          container: e.container,
          overflow: e.overflow,
          members: shapeOf(e.members),
        },
  );
}

function run() {
  return renderHook(() => useLayoutOrder(slot, contributions));
}

describe("useLayoutOrder", () => {
  it("is loading while the config document is", () => {
    config = { status: "loading", refetch };
    expect(run().result.current.status).toBe("loading");
  });

  it("is the layout order, hidden dropped, once ready", () => {
    config = { status: "ready", data: { items: LAYOUT }, refetch };
    const r = run().result.current;
    expect(r.status).toBe("ready");
    expect(shapeOf(r.status === "ready" ? r.data : undefined)).toEqual([
      "c",
      "a",
    ]);
  });

  it("keeps the nodes, an overflow's members inside it", () => {
    config = {
      status: "ready",
      data: {
        items: [
          "test.plugin:c",
          { type: "divider", id: "rule" },
          { type: "overflow", id: "more", items: ["test.plugin:a"] },
          "test.plugin:b",
        ],
      },
      refetch,
    };
    const r = run().result.current;
    expect(shapeOf(r.status === "ready" ? r.data : undefined)).toEqual([
      "c",
      { node: "rule", container: false, overflow: false, members: [] },
      { node: "more", container: true, overflow: true, members: ["a"] },
      "b",
    ]);
  });

  it("draws a node through its node type, handing a container its children", () => {
    config = {
      status: "ready",
      data: {
        items: [
          { type: "divider", id: "rule" },
          { type: "overflow", id: "more", items: ["test.plugin:a"] },
          {
            type: "header",
            id: "shut",
            collapsed: true,
            items: ["test.plugin:b"],
          },
        ],
      },
      refetch,
    };
    const r = run().result.current;
    const [rule, more, shut] = r.status === "ready" ? r.data : [];
    const args = { children: "drawn", orientation: "horizontal" } as const;
    expect(rule?.kind === "node" && rule.render(args)).toBe("divider:rule");
    expect(more?.kind === "node" && more.render(args)).toEqual({
      menu: "drawn",
    });
    // A collapsed container draws no members.
    expect(shut?.kind === "node" && shut.render(args)).toEqual({
      header: null,
    });
  });

  it("throws, naming the slot and the type, for a node type nobody draws", () => {
    config = {
      status: "ready",
      data: { items: [{ type: "mystery", id: "x" }, "test.plugin:a"] },
      refetch,
    };
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => run()).toThrow(/"test\.slot".*"mystery"/);
  });

  it("carries the last-known layout on an error with stale", () => {
    config = { status: "error", error, stale: { items: LAYOUT }, refetch };
    const r = run().result.current;
    expect(r.status).toBe("error");
    expect(shapeOf(r.status === "error" ? r.stale : undefined)).toEqual([
      "c",
      "a",
    ]);
  });

  it("never falls back to the raw order on an error with nothing known", () => {
    config = { status: "error", error, refetch };
    const r = run().result.current;
    expect(r.status).toBe("error");
    expect(r.status === "error" ? r.stale : "not-error").toBeUndefined();
  });

  it("keeps its identity across renders with the same inputs", () => {
    config = { status: "ready", data: { items: LAYOUT }, refetch };
    const { result, rerender } = run();
    const first = result.current;
    rerender();
    expect(result.current).toBe(first);
  });
});
