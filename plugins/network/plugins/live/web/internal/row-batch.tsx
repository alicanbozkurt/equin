import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import {
  createRowReadGate,
  RowReadScope,
  type ResourceResult,
  type RowReadGate,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { useLive } from "./use-live";
import {
  idKeyOf,
  type LiveRowsCollection,
} from "@plugins/network/plugins/live/core";

// A list's rows read by id, one read per collection (task-1795743274-oyeezx,
// decision D27). Every `useLive(c, { id })` drawn inside a list row
// (`LiveRowScope`) is a member of its list's batch: the list holds ONE
// `useLive(c, { ids })` per collection over the ids its ON-SCREEN rows ask
// for (`LiveRowsHost`), and each row reads its row out of it. A row off
// screen asks for nothing (its reads are held: live-state's
// `RowReadScope`), so a list of 73 rows with 20 on screen and 3 chips each
// reading a row of their own collection holds 3 subscriptions, not 219.
//
// The set follows the screen: a row coming on screen adds its id, one leaving
// drops it — a new `{ ids }` tuple, its old one released at once. A row whose
// id was already answered keeps that answer while the new tuple loads, so a
// row on screen never flashes back to loading when another row scrolls in.

/** One row's answer, as the `:rows` read of its one id would be: `[row]` or `[]`. */
type RowAnswer = ResourceResult<readonly unknown[]>;

// biome-ignore lint/suspicious/noExplicitAny: a batch holds collections of every row type; each member reads its own back by its collection.
type AnyRowsCollection = LiveRowsCollection<any>;

/** What a batch reads for one collection: the ids wanted, in a stable order. */
export interface BatchWanted {
  collection: AnyRowsCollection;
  ids: readonly string[];
}

/**
 * The rows the members of one list read by id, per collection: who wants
 * which id (refcounted), and the answer each id last had.
 */
export class RowBatch {
  private readonly wanted = new Map<
    string,
    { collection: AnyRowsCollection; ids: Map<string, number> }
  >();
  private readonly answers = new Map<string, RowAnswer>();
  private readonly listeners = new Map<string, Set<() => void>>();
  private readonly wantedListeners = new Set<() => void>();
  private snapshot: readonly BatchWanted[] = [];

  /** A member wants `id` of `collection` read; the returned call releases it. */
  want(collection: AnyRowsCollection, id: string): () => void {
    const ck = collection.key;
    let entry = this.wanted.get(ck);
    if (entry === undefined) {
      entry = { collection, ids: new Map() };
      this.wanted.set(ck, entry);
    }
    const ids = entry.ids;
    const n = ids.get(id) ?? 0;
    ids.set(id, n + 1);
    if (n === 0) this.wantedMoved();
    return () => {
      const left = (ids.get(id) ?? 1) - 1;
      if (left > 0) {
        ids.set(id, left);
        return;
      }
      ids.delete(id);
      if (ids.size === 0 && this.wanted.get(ck)?.ids === ids) {
        this.wanted.delete(ck);
      }
      // Nobody reads it any more: its answer goes (a member that comes back
      // keeps its own last answer meanwhile).
      this.answers.delete(memberKey(ck, id));
      this.wantedMoved();
    };
  }

  /** The answer `id` of the collection keyed `ck` last had; `undefined`: none yet. */
  read(ck: string, id: string): RowAnswer | undefined {
    return this.answers.get(memberKey(ck, id));
  }

  subscribe(ck: string, id: string, onChange: () => void): () => void {
    const k = memberKey(ck, id);
    let set = this.listeners.get(k);
    if (set === undefined) {
      set = new Set();
      this.listeners.set(k, set);
    }
    set.add(onChange);
    return () => {
      set.delete(onChange);
      if (set.size === 0) this.listeners.delete(k);
    };
  }

  /** What to read, per collection — a new array only when the sets moved. */
  readonly wantedNow = (): readonly BatchWanted[] => this.snapshot;

  readonly subscribeWanted = (onChange: () => void): (() => void) => {
    this.wantedListeners.add(onChange);
    return () => this.wantedListeners.delete(onChange);
  };

  /**
   * The read of `ids` of the collection keyed `ck` answered `result`: each
   * id's answer is its row (`[]`: not in the collection). While the read
   * loads, an id answered before keeps its answer.
   */
  publish(
    collection: AnyRowsCollection,
    ids: readonly string[],
    result: ResourceResult<readonly unknown[]>,
  ): void {
    const ck = collection.key;
    const keyOf = idKeyOf(collection.id);
    const rowsOf = (rows: readonly unknown[]): Map<string, unknown> =>
      new Map(rows.map((r) => [keyOf(r), r]));
    // The rows the read holds, by id: its answer, or what it held before a
    // failure (none while it loads).
    let byId: Map<string, unknown> | null;
    switch (result.status) {
      case "ready":
        byId = rowsOf(result.data);
        break;
      case "error":
        byId = result.stale === undefined ? null : rowsOf(result.stale);
        break;
      case "loading":
        byId = null;
        break;
    }
    const { refetch } = result;
    for (const id of ids) {
      // A member released meanwhile wants no answer.
      if (this.wanted.get(ck)?.ids.has(id) !== true) continue;
      const k = memberKey(ck, id);
      const prev = this.answers.get(k);
      let next: RowAnswer;
      switch (result.status) {
        case "ready": {
          const row = byId?.get(id);
          next =
            prev?.status === "ready" &&
            prev.data.length === (row === undefined ? 0 : 1) &&
            prev.data[0] === row
              ? prev
              : {
                  status: "ready",
                  data: row === undefined ? [] : [row],
                  refetch,
                };
          break;
        }
        case "loading":
          // Answered before (the set moved, a new tuple loads): kept.
          if (prev !== undefined && prev.status !== "loading") continue;
          next = prev ?? { status: "loading", refetch };
          break;
        case "error": {
          const row = byId?.get(id);
          const held =
            row !== undefined
              ? [row]
              : prev?.status === "ready"
                ? prev.data
                : undefined;
          next =
            held === undefined
              ? { status: "error", error: result.error, refetch }
              : { status: "error", error: result.error, stale: held, refetch };
          break;
        }
      }
      if (next === prev) continue;
      this.answers.set(k, next);
      for (const l of [...(this.listeners.get(k) ?? [])]) l();
    }
  }

  private wantedMoved(): void {
    this.snapshot = [...this.wanted.values()].map(({ collection, ids }) => ({
      collection,
      ids: [...ids.keys()].sort(),
    }));
    for (const l of [...this.wantedListeners]) l();
  }
}

function memberKey(ck: string, id: string): string {
  return `${ck}\u0000${id}`;
}

/** A list's row reads: which of its rows are on screen, and its batch. */
interface RowsHost {
  gate: RowReadGate;
  batch: RowBatch;
}

const RowsHostContext = createContext<RowsHost | null>(null);

/** The batch of the list this subtree is drawn in — `null` outside every list. */
export function useRowBatch(): RowBatch | null {
  return useContext(RowsHostContext)?.batch ?? null;
}

/**
 * The host of a list's row reads: `onScreen` is the set of row keys the list
 * has on screen (`null`: not measured yet — every row's reads wait for the
 * measurement), and `onReaders` is called once, when a live read is first
 * drawn in one of its rows (the list starts measuring then: a list whose
 * rows read nothing watches nothing). Each row is drawn under
 * {@link LiveRowScope}; the batch's reads are drawn here, beside `children`.
 */
export function LiveRowsHost({
  onScreen,
  onReaders,
  children,
}: {
  onScreen: ReadonlySet<string> | null;
  onReaders: () => void;
  children: ReactNode;
}): ReactNode {
  const [host] = useState(() => {
    const gate = createRowReadGate();
    return { gate, batch: new RowBatch(), setOnScreen: gate.set };
  });
  const read = useSyncExternalStore(
    host.gate.subscribeRead,
    host.gate.isRead,
    host.gate.isRead,
  );
  useEffect(() => {
    if (read) onReaders();
  }, [read, onReaders]);
  // In the commit: a row's scope reads the gate in render, so the set it
  // reads must be the one this render was given before any row re-renders.
  useLayoutEffect(() => {
    host.setOnScreen(onScreen);
  }, [host, onScreen]);
  const wanted = useSyncExternalStore(
    host.batch.subscribeWanted,
    host.batch.wantedNow,
    host.batch.wantedNow,
  );
  return (
    <RowsHostContext.Provider value={host}>
      {children}
      {wanted.flatMap((w) =>
        chunksOf(w.ids, w.collection.rows.point.maxIds).map((ids, i) => (
          <BatchRead
            key={`${w.collection.key}\u0000${i}`}
            batch={host.batch}
            collection={w.collection}
            ids={ids}
          />
        )),
      )}
    </RowsHostContext.Provider>
  );
}

/**
 * Draws `children` as the row keyed `rowKey` of the enclosing
 * {@link LiveRowsHost}'s list: its reads are held while the row is off
 * screen, and its `useLive(c, { id })` reads join the list's batch. A view
 * drawn with no list host around it (a view's own unit test, rendered without
 * its DataView body) has no screen to follow: its rows read as any subtree.
 */
export function LiveRowScope({
  rowKey,
  children,
}: {
  rowKey: string;
  children: ReactNode;
}): ReactNode {
  const host = useContext(RowsHostContext);
  if (host === null) return children;
  return (
    <RowReadScope gate={host.gate} rowKey={rowKey}>
      {children}
    </RowReadScope>
  );
}

/** One `{ ids }` read of a batch's collection, published to the batch. */
function BatchRead({
  batch,
  collection,
  ids,
}: {
  batch: RowBatch;
  collection: AnyRowsCollection;
  ids: readonly string[];
}): null {
  // The id set's own read — the writes predicted on its rows drawn
  // (`./row-overlay`), so a member draws its row as is.
  const result = useLive(collection, { ids }) as ResourceResult<
    readonly unknown[]
  >;
  useEffect(() => {
    batch.publish(collection, ids, result);
  }, [batch, collection, ids, result]);
  return null;
}

function chunksOf(
  ids: readonly string[],
  size: number,
): readonly (readonly string[])[] {
  if (ids.length <= size) return [ids];
  const out: string[][] = [];
  for (let i = 0; i < ids.length; i += size) out.push(ids.slice(i, i + size));
  return out;
}

/**
 * A member's read of `id` from `batch` (`null` id: nothing wanted): the
 * answer the batch holds for it — or, while nothing is wanted (its row is
 * off screen: held) or the batch has no answer yet, the last answer this
 * member had for that id, else `loading`.
 */
export function useBatchedRow(
  batch: RowBatch | null,
  collection: AnyRowsCollection,
  id: string | null,
  wanting: boolean,
): RowAnswer {
  const ck = collection.key;
  useEffect(() => {
    if (batch === null || id === null || !wanting) return;
    return batch.want(collection, id);
  }, [batch, collection, id, wanting]);
  const subscribe = useCallback(
    (onChange: () => void) =>
      batch === null || id === null
        ? () => {}
        : batch.subscribe(ck, id, onChange),
    [batch, ck, id],
  );
  const read = () =>
    batch === null || id === null ? undefined : batch.read(ck, id);
  const answer = useSyncExternalStore(subscribe, read, read);
  // The last answer this member drew for its id: what it keeps showing while
  // it has none better — held (its row off screen), and back on screen until
  // the new set answers (the batch forgot the id when the row left, so its
  // first answer then is `loading`, which never replaces a known one).
  const [kept, setKept] = useState<{ id: string; answer: RowAnswer } | null>(
    null,
  );
  const known = kept !== null && kept.id === id ? kept.answer : undefined;
  const shown =
    answer === undefined || (answer.status === "loading" && known !== undefined)
      ? known
      : answer;
  if (shown !== undefined && id !== null && shown !== known) {
    setKept({ id, answer: shown });
  }
  return shown ?? LOADING;
}

const LOADING: RowAnswer = {
  status: "loading",
  refetch: () => Promise.resolve(),
};
