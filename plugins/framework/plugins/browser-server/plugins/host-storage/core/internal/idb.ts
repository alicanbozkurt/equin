// The few IndexedDB calls this plugin makes, as promises. Kept to what it
// needs: one object store of entries keyed by [store, key], read whole at open
// and written one transaction per change.

import { idbFailureOf } from "@plugins/primitives/plugins/dom/plugins/indexed-db-failure/core";
import {
  ConnectionClosedByBrowserError,
  StorageUnavailableError,
  type ConnectionLoss,
} from "./errors";

export function idbRequest<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error("IndexedDB request failed"));
  });
}

/**
 * Resolves when `tx` commits; rejects at its first failed request (or its
 * abort). A request error nothing handles (no request here prevents one)
 * always aborts its transaction, so the first one already decides — and it is
 * the only signal some closes give: Chromium, closing a connection under its
 * holder (the site's data cleared), fails every pending request with
 * `AbortError` and never fires the transaction's `abort` (measured
 * 2026-12-06, `apps/website/landing/screenshot`'s `e2e/storage-closed.ts`), so
 * waiting for `abort` left a boot's write pending for good.
 */
export function idbDone(tx: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () =>
      reject(tx.error ?? new Error("IndexedDB transaction aborted"));
    tx.onerror = (event) => {
      const target = event.target as IDBRequest | null;
      reject(
        target?.error ??
          tx.error ??
          new Error("IndexedDB request failed in its transaction"),
      );
    };
  });
}

/**
 * A connection to one database, as this plugin holds it: transactions and its
 * own close, nothing else — so every transaction goes through the one place
 * that knows whether the connection was closed HERE.
 */
export interface IdbConnection {
  /**
   * `db.transaction`, except on a connection the browser took away:
   * throws `ConnectionClosedByBrowserError` instead of a bare
   * `InvalidStateError` ("The database connection is closing").
   */
  transaction(
    stores: string | readonly string[],
    mode?: IDBTransactionMode,
  ): IDBTransaction;
  /** Close it; nothing may use it after. */
  close(): void;
}

/** Marks a connection already watched: `watchConnection` runs once per connection. */
const watched = new WeakSet<IDBDatabase>();

/**
 * Watch a connection this worker holds, so the browser taking it away is a
 * handled outcome, never a bare `InvalidStateError` deep in a boot:
 *
 * - The browser may close it on its own ("forcibly close" in the IndexedDB
 *   spec — `ConnectionLoss`). It is then close-pending at once — its `close`
 *   event follows as a later task — so `transaction()` throws
 *   `InvalidStateError`. That is the only `InvalidStateError` it can throw on
 *   a connection that is neither being upgraded (never used during
 *   `onupgradeneeded` here, nor by IDBFS) nor closed by its holder, so one on
 *   a connection never closed here is the browser's close, thrown as
 *   `ConnectionClosedByBrowserError`.
 * - A `versionchange` (another context deleting or upgrading it) is
 *   answered by closing it here at once, so that context is not blocked —
 *   and the connection counts as taken away, not closed by its holder.
 *
 * Either way `onLost` hears it once, at the first sign (the throw, or the
 * event): the storage then ends the host (`serve.ts`), whose pages start a
 * fresh worker on a connection of its own. Patches the connection's own
 * `transaction` and `close`, so it holds for a connection someone else
 * opened and keeps (PGlite's IDBFS: `database/pglite`), whoever calls them.
 */
export function watchConnection(
  db: IDBDatabase,
  name: string,
  onLost: (err: ConnectionClosedByBrowserError) => void,
): void {
  if (watched.has(db)) return;
  watched.add(db);
  let closedHere = false;
  let lost: ConnectionClosedByBrowserError | null = null;
  /** The loss, named at its first sign; the same one after. */
  const lose = (
    loss: ConnectionLoss,
    cause: unknown,
  ): ConnectionClosedByBrowserError => {
    if (lost === null) {
      lost = new ConnectionClosedByBrowserError(name, loss, cause);
      console.warn(lost.message);
      onLost(lost);
    }
    return lost;
  };
  const transaction = db.transaction.bind(db);
  const close = db.close.bind(db);
  db.transaction = ((
    stores: string | string[],
    mode?: IDBTransactionMode,
    options?: IDBTransactionOptions,
  ) => {
    try {
      return transaction(stores, mode, options);
    } catch (err) {
      if (
        !closedHere &&
        err instanceof DOMException &&
        err.name === "InvalidStateError"
      ) {
        throw lose("closed", err);
      }
      throw err;
    }
  }) as IDBDatabase["transaction"];
  db.close = () => {
    closedHere = true;
    close();
  };
  // Fired only for a close the holder did not make (the spec's forced close).
  db.addEventListener("close", (event) => {
    if (!closedHere) lose("closed", event);
  });
  db.addEventListener("versionchange", (event) => {
    if (closedHere) return;
    lose("versionchange", event);
    // Not `db.close`: closed so, the holder's later transaction would read
    // as its own bug, while it is the browser's doing.
    close();
  });
}

/**
 * Open (creating) `name` with the given object stores, watched
 * (`watchConnection`): `onLost` hears the browser taking it away.
 */
export async function idbConnect(
  name: string,
  objectStores: readonly string[],
  onLost: (err: ConnectionClosedByBrowserError) => void,
): Promise<IdbConnection> {
  const db = await unavailableAsTyped(name, idbOpen(name, objectStores));
  watchConnection(db, name, onLost);
  return {
    transaction: (stores, mode) =>
      db.transaction(stores as string | string[], mode),
    close: () => db.close(),
  };
}

/** Open (creating) `name` with the given object stores. */
function idbOpen(
  name: string,
  objectStores: readonly string[],
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => {
      for (const s of objectStores) {
        if (!req.result.objectStoreNames.contains(s))
          req.result.createObjectStore(s);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(req.error ?? new Error(`IndexedDB: could not open ${name}`));
    req.onblocked = () =>
      reject(
        new Error(
          `IndexedDB: opening ${name} is blocked by an older connection that will not close`,
        ),
      );
  });
}

/**
 * `opening`, except that the browser refusing to open `name` (its own storage
 * failed or refused this context: `idbFailureOf`'s `unavailable`) rejects
 * `StorageUnavailableError`. Only an OPEN is read so: nothing was written yet,
 * so the storage can still be served from memory. A failure later (a
 * transaction) stays the error it is.
 */
async function unavailableAsTyped<T>(
  name: string,
  opening: Promise<T>,
): Promise<T> {
  try {
    return await opening;
  } catch (err) {
    const failure = idbFailureOf(err);
    if (failure.kind === "unavailable") {
      throw new StorageUnavailableError(
        name,
        `${failure.name}: ${failure.message}`,
        err,
      );
    }
    throw err;
  }
}

/**
 * Whether the browser opens `name`, without creating it or changing it: an
 * existing database opens as it is (no version, so never upgraded) and is
 * closed at once (`present`); an absent one's creation is aborted
 * (`absent`). Rejects
 * `StorageUnavailableError` when the browser refuses (the open itself, before
 * any upgrade: WebKit opens the database's file first), and any other error
 * as it is.
 *
 * What `open.ts` asks of PGlite's IDBFS database before it touches anything:
 * PGlite opens it later, inside the boot, where a refusal could no longer be
 * served from memory.
 */
export function idbProbeOpen(name: string): Promise<"present" | "absent"> {
  return unavailableAsTyped(
    name,
    new Promise<"present" | "absent">((resolve, reject) => {
      const req = indexedDB.open(name);
      let absent = false;
      req.onupgradeneeded = () => {
        absent = true;
        req.transaction!.abort();
      };
      req.onsuccess = () => {
        req.result.close();
        resolve("present");
      };
      req.onerror = () => {
        if (absent) resolve("absent");
        else
          reject(req.error ?? new Error(`IndexedDB: could not open ${name}`));
      };
    }),
  );
}
