import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, renderHook } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  PluginProvider,
  type Contribution,
  type LoadedPlugin,
} from "@plugins/framework/plugins/web-sdk/core";
import type { SlotHandle } from "@plugins/framework/plugins/slot-declaration/core";
import type { ResourceResult } from "@plugins/network/plugins/live/plugins/live-state/web";
import { defineRenderSlot } from "../internal/render-slot";
import { SlotRender } from "../internal/slots";
import {
  slotLayoutItems,
  useSlotLayout,
  useSlotOrder,
} from "../internal/slot-order";
import type { SlotLayoutEntry } from "../internal/types";

afterEach(cleanup);

/**
 * `useSlotLayout` / `useSlotOrder` answer a read: without a layout engine the
 * registration order is known at once (ready, items only); with one, its
 * answer — loading included — passes through untouched, so a host can never
 * draw the raw order in its place. `useSlotOrder` is the flat read of an
 * items-only slot, and refuses a node rather than drop it.
 */

type Layout = readonly SlotLayoutEntry<Contribution>[];
type UseOrder = (
  slot: SlotHandle,
  contributions: readonly Contribution[],
) => ResourceResult<Layout>;

const loading: ResourceResult<Layout> = {
  status: "loading",
  refetch: () => Promise.resolve(),
};

function fixture(orders: UseOrder[]) {
  const slot = defineRenderSlot<{ label: string }>({ layout: "items" });
  const plugin = {
    id: "slot-order-test",
    description: "slot order fixture",
    contributions: [
      slot({ id: "a", label: "A" }),
      slot({ id: "b", label: "B" }),
      ...orders.map((useOrder) => SlotRender.Order({ useOrder } as never)),
    ],
    slots: { bar: slot },
  } as unknown as LoadedPlugin;
  const wrapper = ({ children }: { children: ReactNode }) => (
    <PluginProvider plugins={[plugin]}>{children}</PluginProvider>
  );
  return { slot, wrapper };
}

describe("useSlotOrder", () => {
  it("is ready in registration order with no Order contributed", () => {
    const { slot, wrapper } = fixture([]);
    const { result, rerender } = renderHook(() => useSlotOrder(slot), {
      wrapper,
    });
    const r = result.current;
    expect(r.status).toBe("ready");
    expect(r.status === "ready" ? r.data.map((c) => c.id) : []).toEqual([
      "a",
      "b",
    ]);
    rerender();
    expect(result.current).toBe(r);
  });

  it("passes a contributed order's loading arm through", () => {
    const useOrder = vi.fn<UseOrder>(() => loading);
    const { slot, wrapper } = fixture([useOrder]);
    const { result } = renderHook(() => useSlotOrder(slot), { wrapper });
    expect(result.current.status).toBe("loading");
    expect(useOrder).toHaveBeenCalled();
  });

  it("throws when more than one Order is contributed", () => {
    const useOrder: UseOrder = () => loading;
    const { slot, wrapper } = fixture([useOrder, useOrder]);
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useSlotOrder(slot), { wrapper })).toThrow(
      /2 SlotRender.Order contributions/,
    );
  });
});

describe("useSlotLayout", () => {
  it("is every contribution as an item, in registration order, with no Order", () => {
    const { slot, wrapper } = fixture([]);
    const { result } = renderHook(() => useSlotLayout(slot), { wrapper });
    const r = result.current;
    expect(r.status === "ready" ? r.data.map((e) => e.kind) : []).toEqual([
      "item",
      "item",
    ]);
  });

  it("passes a contributed tree through, nodes and members included", () => {
    const node = (members: Layout): SlotLayoutEntry<Contribution> => ({
      kind: "node",
      key: "more",
      container: true,
      overflow: true,
      members,
      render: () => null,
    });
    const useOrder: UseOrder = (_slot, contributions) => ({
      status: "ready",
      data: [
        { kind: "item", contribution: contributions[1]! },
        node([{ kind: "item", contribution: contributions[0]! }]),
      ],
      refetch: () => Promise.resolve(),
    });
    const { slot, wrapper } = fixture([useOrder]);
    const { result } = renderHook(() => useSlotLayout(slot), { wrapper });
    const r = result.current;
    if (r.status !== "ready") throw new Error("not ready");
    expect(r.data[1]?.kind).toBe("node");
    expect(slotLayoutItems(r.data).map((c) => c.id)).toEqual(["b", "a"]);
    // The flat read refuses the node rather than drop it.
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => renderHook(() => useSlotOrder(slot), { wrapper })).toThrow(
      /places a node \("more"\)/,
    );
  });

  it("takes only an items-only slot flat — a type error otherwise", () => {
    const nodes = defineRenderSlot<{ label: string }>();
    const items = defineRenderSlot<{ label: string }>({ layout: "items" });
    // Type-level only: never called.
    const useTypeCheck = () => {
      // @ts-expect-error — a render slot whose layout may carry nodes is read as a tree.
      useSlotOrder(nodes);
      useSlotOrder(items);
      useSlotLayout(nodes);
    };
    expect(typeof useTypeCheck).toBe("function");
    expect(nodes.meta.layoutNodes).toBe(true);
    expect(items.meta.layoutNodes).toBe(false);
  });
});
