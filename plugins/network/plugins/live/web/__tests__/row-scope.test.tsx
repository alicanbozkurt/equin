/**
 * A list's row reads (`LiveRowsHost` / `LiveRowScope`, task-1795743274-oyeezx):
 * every live read drawn in a row is held while the row is off screen, and a
 * row's `useLive(c, { id })` is a member of ONE `{ ids }` read per collection
 * over the rows on screen. Over `createLiveStateHarness` (a real client and
 * its QueryClient); what is subscribed is read off the client's own
 * observe / unobserve calls.
 */

import { describe, expect, it, vi } from "vitest";

vi.mock(
  "@plugins/primitives/plugins/log-channels/web",
  async (importOriginal) => ({
    ...(await importOriginal<object>()),
    clientLog: () => {},
  }),
);

import { act, render, waitFor } from "@testing-library/react";
import { z } from "zod";
import { queryKeyFor } from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  createLiveStateHarness,
  type LiveStateHarness,
} from "@plugins/network/plugins/live/plugins/live-state/web/testing";
import { liveCollection, liveValue } from "@plugins/network/plugins/live/core";
import { fieldsToZodObject } from "@plugins/fields/core";
import { intField } from "@plugins/fields/plugins/int/plugins/config/core";
import { textField } from "@plugins/fields/plugins/text/plugins/config/core";
import {
  LiveRowScope,
  LiveRowsHost,
  useLive,
} from "@plugins/network/plugins/live/web";

const ROW_FIELDS = {
  id: textField({ label: "Id" }),
  n: intField({ label: "N", filterable: false }),
};
const Row = fieldsToZodObject(ROW_FIELDS);
type Row = z.infer<typeof Row>;

let seq = 0;
function collection() {
  return liveCollection(`test.row-scope.${seq++}`, {
    fields: ROW_FIELDS,
    id: "id",
    sortable: ["n"],
    default: { orderBy: [["n", "asc"]], limit: 2 },
    maxLimit: 50,
  });
}
function value() {
  return liveValue(`test.row-scope.value.${seq++}`, {
    schema: z.number(),
    params: ["id"],
  });
}

const row = (i: number): Row => ({ id: `r${i}`, n: i });
const KEYS = Array.from({ length: 10 }, (_, i) => `r${i}`);

/** The tuples the client holds observed now, per key (observe − unobserve). */
function observedTuples(live: LiveStateHarness) {
  const held = new Map<string, number>();
  const id = (key: string, params: unknown) =>
    `${key} ${JSON.stringify(params ?? {})}`;
  const observe = live.notifications.observe.bind(live.notifications);
  const unobserve = live.notifications.unobserve.bind(live.notifications);
  vi.spyOn(live.notifications, "observe").mockImplementation(
    (key, params, ...rest) => {
      held.set(id(key, params), (held.get(id(key, params)) ?? 0) + 1);
      observe(key, params, ...rest);
    },
  );
  vi.spyOn(live.notifications, "unobserve").mockImplementation(
    (key, params, ...rest) => {
      const k = id(key, params);
      const n = (held.get(k) ?? 0) - 1;
      if (n > 0) held.set(k, n);
      else held.delete(k);
      unobserve(key, params, ...rest);
    },
  );
  vi.spyOn(live.notifications, "hasEverBeenReady").mockReturnValue(true);
  return (prefix: string) =>
    [...held.keys()].filter((k) => k.startsWith(`${prefix} `)).sort();
}

describe("a list's row reads", () => {
  it("rows read by id share ONE { ids } read over the rows on screen, each handed its own row", async () => {
    const c = collection();
    const live = createLiveStateHarness();
    const subs = observedTuples(live);
    const seen = new Map<string, unknown>();
    const onReaders = vi.fn();
    function Probe({ id }: { id: string }) {
      seen.set(id, useLive(c, { id }));
      return null;
    }
    const List = ({ onScreen }: { onScreen: ReadonlySet<string> | null }) => (
      <live.Wrapper>
        <LiveRowsHost onScreen={onScreen} onReaders={onReaders}>
          {KEYS.map((k) => (
            <LiveRowScope key={k} rowKey={k}>
              <Probe id={k} />
            </LiveRowScope>
          ))}
        </LiveRowsHost>
      </live.Wrapper>
    );
    const view = render(<List onScreen={null} />);
    // Not measured yet: nothing read, but the list is told its rows read.
    expect(subs(`${c.key}:rows`)).toEqual([]);
    expect(onReaders).toHaveBeenCalledTimes(1);

    view.rerender(<List onScreen={new Set(["r1", "r3"])} />);
    await waitFor(() =>
      expect(subs(`${c.key}:rows`)).toEqual([`${c.key}:rows {"ids":"r1,r3"}`]),
    );
    act(() => {
      live.queryClient.setQueryData(
        queryKeyFor(`${c.key}:rows`, { ids: "r1,r3" }),
        [row(1), row(3)],
      );
    });
    await waitFor(() =>
      expect(seen.get("r3")).toMatchObject({
        status: "ready",
        found: true,
        row: row(3),
      }),
    );
    expect(seen.get("r1")).toMatchObject({ found: true, row: row(1) });
    // Off screen: no read, loading.
    expect(seen.get("r5")).toMatchObject({ status: "loading" });
    expect(onReaders).toHaveBeenCalledTimes(1);
  });

  it("the set follows the screen: a row leaving drops its id and keeps the answer it drew; one entering is added", async () => {
    const c = collection();
    const live = createLiveStateHarness();
    const subs = observedTuples(live);
    const seen = new Map<string, unknown>();
    function Probe({ id }: { id: string }) {
      seen.set(id, useLive(c, { id }));
      return null;
    }
    const List = ({ onScreen }: { onScreen: ReadonlySet<string> }) => (
      <live.Wrapper>
        <LiveRowsHost onScreen={onScreen} onReaders={() => {}}>
          {KEYS.map((k) => (
            <LiveRowScope key={k} rowKey={k}>
              <Probe id={k} />
            </LiveRowScope>
          ))}
        </LiveRowsHost>
      </live.Wrapper>
    );
    const view = render(<List onScreen={new Set(["r1", "r2"])} />);
    await waitFor(() =>
      expect(subs(`${c.key}:rows`)).toEqual([`${c.key}:rows {"ids":"r1,r2"}`]),
    );
    act(() => {
      live.queryClient.setQueryData(
        queryKeyFor(`${c.key}:rows`, { ids: "r1,r2" }),
        [row(1), row(2)],
      );
    });
    await waitFor(() =>
      expect(seen.get("r1")).toMatchObject({ found: true, row: row(1) }),
    );

    view.rerender(<List onScreen={new Set(["r2", "r4"])} />);
    await waitFor(() =>
      expect(subs(`${c.key}:rows`)).toContain(`${c.key}:rows {"ids":"r2,r4"}`),
    );
    // r2 stays on screen: it keeps its row while the new set loads.
    expect(seen.get("r2")).toMatchObject({ found: true, row: row(2) });
    // r1 left: held, it keeps what it drew.
    expect(seen.get("r1")).toMatchObject({ found: true, row: row(1) });
    act(() => {
      live.queryClient.setQueryData(
        queryKeyFor(`${c.key}:rows`, { ids: "r2,r4" }),
        [row(2), row(4)],
      );
    });
    await waitFor(() =>
      expect(seen.get("r4")).toMatchObject({ found: true, row: row(4) }),
    );

    // r1 comes back: a new set loads, and r1 never flashes back to loading
    // meanwhile — it draws what it drew until the set answers.
    const r1Drawn: unknown[] = [];
    function Watch() {
      r1Drawn.push(seen.get("r1"));
      return null;
    }
    view.rerender(
      <>
        <List onScreen={new Set(["r1", "r2", "r4"])} />
        <Watch />
      </>,
    );
    await waitFor(() =>
      expect(subs(`${c.key}:rows`)).toContain(
        `${c.key}:rows {"ids":"r1,r2,r4"}`,
      ),
    );
    expect(seen.get("r1")).toMatchObject({ found: true, row: row(1) });
    for (const drawn of r1Drawn) {
      expect(drawn).toMatchObject({ status: "ready", found: true });
    }
  });

  it("any other read in a row is held off screen: no subscription, and it keeps the value it had", async () => {
    const v = value();
    const live = createLiveStateHarness();
    const subs = observedTuples(live);
    let read: unknown;
    function Probe() {
      read = useLive(v, { id: "x" });
      return null;
    }
    const List = ({ onScreen }: { onScreen: ReadonlySet<string> }) => (
      <live.Wrapper>
        <LiveRowsHost onScreen={onScreen} onReaders={() => {}}>
          <LiveRowScope rowKey="r0">
            <Probe />
          </LiveRowScope>
        </LiveRowsHost>
      </live.Wrapper>
    );
    const view = render(<List onScreen={new Set()} />);
    expect(subs(v.key)).toEqual([]);
    expect(read).toMatchObject({ status: "loading" });

    view.rerender(<List onScreen={new Set(["r0"])} />);
    await waitFor(() => expect(subs(v.key)).toEqual([`${v.key} {"id":"x"}`]));
    act(() => {
      live.queryClient.setQueryData(queryKeyFor(v.key, { id: "x" }), 7);
    });
    await waitFor(() =>
      expect(read).toMatchObject({ status: "ready", data: 7 }),
    );

    view.rerender(<List onScreen={new Set()} />);
    await waitFor(() => expect(subs(v.key)).toEqual([]));
    expect(read).toMatchObject({ status: "ready", data: 7 });
  });

  it("a read outside every row is never held", async () => {
    const v = value();
    const live = createLiveStateHarness();
    const subs = observedTuples(live);
    function Probe() {
      useLive(v, { id: "y" });
      return null;
    }
    render(
      <live.Wrapper>
        <LiveRowsHost onScreen={new Set()} onReaders={() => {}}>
          <Probe />
        </LiveRowsHost>
      </live.Wrapper>,
    );
    await waitFor(() => expect(subs(v.key)).toEqual([`${v.key} {"id":"y"}`]));
  });
});
