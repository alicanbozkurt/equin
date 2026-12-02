import { describe, it, expect, afterEach, vi } from "vitest";

const touch = { current: false };
vi.mock(
  "@plugins/primitives/plugins/dom/plugins/input-mode/web",
  async (load) => ({
    ...(await load<object>()),
    useIsTouch: () => touch.current,
  }),
);

import { cleanup, render } from "@testing-library/react";
import type { ReactNode } from "react";
import {
  PluginProvider,
  type Contribution,
  type LoadedPlugin,
} from "@plugins/framework/plugins/web-sdk/core";
import {
  SlotRender,
  type SlotLayoutEntry,
} from "@plugins/primitives/plugins/slot-render/web";
import type { ResourceResult } from "@plugins/network/plugins/live/plugins/live-state/web";
import type { ItemActionProps } from "../../core";
import {
  defineItemActions,
  type ItemActionContribution,
} from "../internal/define-item-actions";
import {
  useItemActionZones,
  type ItemActionArms,
} from "../internal/use-item-action-zones";

// The zone rule, end to end through a real `defineItemActions` set: which arm
// each action lands in for a row, per the view's slots. The arms are rendered
// side by side into labelled boxes, so a test reads "where did X go".

type Row = { id: string; on: boolean };

afterEach(() => {
  cleanup();
  touch.current = false;
});

/**
 * A layout, by contribution id: a string is that action; `{ overflow }` an
 * overflow group holding its members; `"|"` a divider. `"loading"` is a
 * layout not known yet.
 */
type LayoutEntrySpec = string | { overflow: LayoutEntrySpec[] };
type LayoutSpec = LayoutEntrySpec[] | "loading";

const refetch = () => Promise.resolve();

/** A `SlotRender.Order` answering `spec` as the slot's layout tree, its nodes
 *  drawn as labelled boxes (an overflow box holding its members). */
function layoutOrder(spec: LayoutSpec): Contribution {
  return SlotRender.Order({
    useOrder: (
      _slot: unknown,
      contributions: readonly Contribution[],
    ): ResourceResult<readonly SlotLayoutEntry<Contribution>[]> => {
      if (spec === "loading") return { status: "loading", refetch };
      let n = 0;
      const build = (
        list: readonly LayoutEntrySpec[],
      ): SlotLayoutEntry<Contribution>[] =>
        list.map((e): SlotLayoutEntry<Contribution> => {
          const key = `node${String(n++)}`;
          if (typeof e === "object") {
            return {
              kind: "node",
              key,
              container: true,
              overflow: true,
              members: build(e.overflow),
              render: ({ children }) => (
                <div data-testid={`overflow:${key}`}>{children}</div>
              ),
            };
          }
          if (e === "|") {
            return {
              kind: "node",
              key,
              container: false,
              overflow: false,
              members: [],
              render: () => <hr data-testid={`divider:${key}`} />,
            };
          }
          const contribution = contributions.find(
            (c: Contribution) => (c as unknown as { id: string }).id === e,
          );
          if (!contribution) throw new Error(`no contribution "${e}"`);
          return { kind: "item", contribution };
        });
      return { status: "ready", data: build(spec), refetch };
    },
  } as never) as unknown as Contribution;
}

function button(id: string) {
  return function Action({ placement }: ItemActionProps<Row>): ReactNode {
    return <button data-testid={id} data-placement={placement} />;
  };
}

/** `useActive` reading the row's own flag. */
const useOn = (row: Row): boolean => row.on;

function setup(
  contributions: Omit<ItemActionContribution<Row>, "component">[],
  layout?: LayoutSpec,
): {
  Actions: ReturnType<typeof defineItemActions<Row>>;
  plugin: LoadedPlugin;
} {
  const Actions = defineItemActions<Row>();
  const plugin = {
    id: "item-action-zones-test",
    description: "zone fixture",
    contributions: [
      ...contributions.map((c) => Actions({ ...c, component: button(c.id) })),
      ...(layout === undefined ? [] : [layoutOrder(layout)]),
    ],
    slots: { actions: Actions },
  } as unknown as LoadedPlugin;
  return { Actions, plugin };
}

function Arms({
  name,
  arms,
  row,
}: {
  name: string;
  arms: ItemActionArms<Row> | null;
  row: Row;
}): ReactNode {
  if (arms === null) return <div data-testid={`${name}:none`} />;
  const target = { row, hasChildren: false };
  return (
    <>
      <div data-testid={`${name}:atRest`}>
        {arms.atRest ? arms.atRest(target) : "null"}
      </div>
      <div data-testid={`${name}:revealed`}>
        {arms.revealed ? arms.revealed(target) : "null"}
      </div>
    </>
  );
}

function mount(
  contributions: Omit<ItemActionContribution<Row>, "component">[],
  opts: { hasPersistentSlot: boolean; hasPrimarySlot: boolean },
  row: Row,
  layout?: LayoutSpec,
) {
  const { Actions, plugin } = setup(contributions, layout);
  function View(): ReactNode {
    const zones = useItemActionZones(Actions, { ...opts, editFields: [] });
    return (
      <>
        <Arms name="cluster" arms={zones.cluster} row={row} />
        <Arms name="primary" arms={zones.primary} row={row} />
      </>
    );
  }
  return render(
    <PluginProvider plugins={[plugin]}>
      <View />
    </PluginProvider>,
  );
}

/** Where (arm box) action `id` landed, or `"nowhere"`. */
function whereIs(utils: ReturnType<typeof render>, id: string): string {
  const el = utils.queryByTestId(id);
  if (!el) return "nowhere";
  const box = el.closest(
    '[data-testid^="cluster:"], [data-testid^="primary:"]',
  );
  return box?.getAttribute("data-testid") ?? "unboxed";
}

const BOTH = { hasPersistentSlot: true, hasPrimarySlot: true };
const OFF: Row = { id: "1", on: false };
const ON: Row = { id: "1", on: true };

describe("useItemActionZones — the rest rule", () => {
  it("persistent rests; revealed is on hover", () => {
    const u = mount(
      [{ id: "keep", zone: "persistent" }, { id: "del" }],
      BOTH,
      OFF,
    );
    expect(whereIs(u, "keep")).toBe("cluster:atRest");
    expect(whereIs(u, "del")).toBe("cluster:revealed");
  });

  it("a revealed action with useActive rests only while active", () => {
    const off = mount([{ id: "pin", useActive: useOn }], BOTH, OFF);
    expect(whereIs(off, "pin")).toBe("cluster:revealed");
    cleanup();
    const on = mount([{ id: "pin", useActive: useOn }], BOTH, ON);
    expect(whereIs(on, "pin")).toBe("cluster:atRest");
  });

  it("a persistent action with useActive rests only while active", () => {
    const off = mount(
      [{ id: "done", zone: "persistent", useActive: useOn }],
      BOTH,
      OFF,
    );
    expect(whereIs(off, "done")).toBe("cluster:revealed");
    cleanup();
    const on = mount(
      [{ id: "done", zone: "persistent", useActive: useOn }],
      BOTH,
      ON,
    );
    expect(whereIs(on, "done")).toBe("cluster:atRest");
  });

  it("an arm nothing can land in is null", () => {
    const u = mount([{ id: "del" }], BOTH, OFF);
    expect(u.getByTestId("cluster:atRest").textContent).toBe("null");
    expect(u.getByTestId("primary:none")).toBeTruthy();
  });

  it("no persistent slot: every cluster action is on hover, whatever its rest state", () => {
    const u = mount(
      [
        { id: "keep", zone: "persistent" },
        { id: "pin", useActive: useOn },
        { id: "del" },
      ],
      { hasPersistentSlot: false, hasPrimarySlot: false },
      ON,
    );
    expect(whereIs(u, "keep")).toBe("cluster:revealed");
    expect(whereIs(u, "pin")).toBe("cluster:revealed");
    expect(whereIs(u, "del")).toBe("cluster:revealed");
    expect(u.getByTestId("cluster:atRest").textContent).toBe("null");
  });
});

describe("useItemActionZones — the primary action", () => {
  it("in a primary slot: revealed on hover, resting only while active, placement primary", () => {
    const off = mount(
      [{ id: "play", zone: "primary", useActive: useOn }, { id: "del" }],
      BOTH,
      OFF,
    );
    expect(whereIs(off, "play")).toBe("primary:revealed");
    expect(off.getByTestId("play").getAttribute("data-placement")).toBe(
      "primary",
    );
    expect(whereIs(off, "del")).toBe("cluster:revealed");
    cleanup();
    const on = mount(
      [{ id: "play", zone: "primary", useActive: useOn }],
      BOTH,
      ON,
    );
    expect(whereIs(on, "play")).toBe("primary:atRest");
  });

  it("without useActive it never rests in its slot", () => {
    const u = mount([{ id: "play", zone: "primary" }], BOTH, ON);
    expect(whereIs(u, "play")).toBe("primary:revealed");
    expect(u.getByTestId("primary:atRest").textContent).toBe("null");
  });

  it("no primary slot: demoted to persistent in the cluster (rests at rest)", () => {
    const u = mount(
      [{ id: "play", zone: "primary" }],
      { hasPersistentSlot: true, hasPrimarySlot: false },
      OFF,
    );
    expect(u.getByTestId("primary:none")).toBeTruthy();
    expect(whereIs(u, "play")).toBe("cluster:atRest");
    expect(u.getByTestId("play").getAttribute("data-placement")).toBe(
      "cluster",
    );
  });

  it("demoted with useActive: still always rests (the table keeps Play visible)", () => {
    const off = mount(
      [{ id: "play", zone: "primary", useActive: useOn }],
      { hasPersistentSlot: true, hasPrimarySlot: false },
      OFF,
    );
    expect(whereIs(off, "play")).toBe("cluster:atRest");
    expect(off.getByTestId("cluster:revealed").textContent).toBe("null");
    cleanup();
    const on = mount(
      [{ id: "play", zone: "primary", useActive: useOn }],
      { hasPersistentSlot: true, hasPrimarySlot: false },
      ON,
    );
    expect(whereIs(on, "play")).toBe("cluster:atRest");
  });

  it("throws on two primary actions", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() =>
      mount(
        [
          { id: "a", zone: "primary" },
          { id: "b", zone: "primary" },
        ],
        BOTH,
        OFF,
      ),
    ).toThrow(/at most one `zone: "primary"`/);
    spy.mockRestore();
  });
});

describe("useItemActionZones — the layout's nodes", () => {
  // The Conversations Queue's shape: Pin inline, then an overflow group
  // holding the rest, a divider between its two groups.
  const QUEUE: LayoutSpec = ["pin", { overflow: ["rename", "|", "close"] }];
  const ACTIONS = [{ id: "pin" }, { id: "rename" }, { id: "close" }];
  const LIST = { hasPersistentSlot: false, hasPrimarySlot: false };

  it("draws the inline action, then the overflow node holding its members and divider", () => {
    const u = mount(ACTIONS, LIST, OFF, QUEUE);
    const revealed = u.getByTestId("cluster:revealed");
    const overflow = u.getByTestId("overflow:node1");
    expect(revealed.contains(overflow)).toBe(true);
    expect(overflow.contains(u.getByTestId("pin"))).toBe(false);
    expect(overflow.contains(u.getByTestId("rename"))).toBe(true);
    expect(overflow.contains(u.getByTestId("close"))).toBe(true);
    const divider = u.getByTestId("divider:node3");
    expect(overflow.contains(divider)).toBe(true);
    // In layout order: rename, the rule, close.
    const order = [...overflow.querySelectorAll("[data-testid]")].map((el) =>
      el.getAttribute("data-testid"),
    );
    expect(order).toEqual(["rename", "divider:node3", "close"]);
  });

  it("drops a container none of whose members land in the arm, and a divider with nothing to separate", () => {
    const u = mount(
      [
        { id: "pin" },
        { id: "rename", zone: "persistent" },
        { id: "close", zone: "persistent" },
      ],
      BOTH,
      OFF,
      QUEUE,
    );
    // The hover arm holds Pin only: the overflow group (both members rest)
    // draws no `⋯` there.
    const revealed = u.getByTestId("cluster:revealed");
    expect(revealed.contains(u.getByTestId("pin"))).toBe(true);
    expect(revealed.querySelector('[data-testid^="overflow:"]')).toBeNull();
    // The at-rest arm holds the group with its two members and their rule.
    const atRest = u.getByTestId("cluster:atRest");
    const overflow = u.getByTestId("overflow:node1");
    expect(atRest.contains(overflow)).toBe(true);
    expect(overflow.contains(u.getByTestId("divider:node3"))).toBe(true);
  });

  it("keeps no divider at the end of what an arm holds", () => {
    const u = mount(
      [{ id: "pin" }, { id: "close", zone: "persistent" }],
      BOTH,
      OFF,
      ["pin", "|", "close"],
    );
    expect(whereIs(u, "pin")).toBe("cluster:revealed");
    expect(whereIs(u, "close")).toBe("cluster:atRest");
    expect(u.queryByTestId("divider:node1")).toBeNull();
  });

  it("on touch, an overflow group's members stand in its place, dividers kept", () => {
    touch.current = true;
    const u = mount(ACTIONS, LIST, OFF, QUEUE);
    expect(u.queryByTestId("overflow:node1")).toBeNull();
    const revealed = u.getByTestId("cluster:revealed");
    const order = [...revealed.querySelectorAll("[data-testid]")].map((el) =>
      el.getAttribute("data-testid"),
    );
    expect(order).toEqual(["pin", "rename", "divider:node3", "close"]);
  });

  it("draws nothing while the layout is loading", () => {
    const u = mount(ACTIONS, LIST, OFF, "loading");
    expect(u.getByTestId("cluster:revealed").textContent).toBe("null");
    expect(u.queryByTestId("pin")).toBeNull();
  });
});
