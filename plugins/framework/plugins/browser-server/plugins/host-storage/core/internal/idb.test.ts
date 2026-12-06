import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import {
  BootInterruptedError,
  ConnectionClosedByBrowserError,
  isClosedByBrowser,
} from "./errors";
import { idbConnect, watchConnection } from "./idb";

const CLOSING =
  "Failed to execute 'transaction' on 'IDBDatabase': The database connection is closing.";

// A connection as an engine keeps it: close-pending once closed (by its holder
// or by the browser), `transaction()` then throwing InvalidStateError; a
// forced close fires `close` as a later task, a versionchange fires
// `versionchange` and waits for the holder to close.
class FakeDb extends EventTarget {
  closePending = false;
  objectStoreNames = { contains: () => true };
  transaction(): IDBTransaction {
    if (this.closePending) {
      throw new DOMException(CLOSING, "InvalidStateError");
    }
    return {} as IDBTransaction;
  }
  close(): void {
    this.closePending = true;
  }
  /** What the browser does when it forcibly closes the connection. */
  forciblyClose(): void {
    this.closePending = true;
    setTimeout(() => this.dispatchEvent(new Event("close")), 0);
  }
  /** Another context deletes or upgrades the database. */
  versionChange(): void {
    this.dispatchEvent(new Event("versionchange"));
  }
}

const asDb = (fake: FakeDb): IDBDatabase => fake as unknown as IDBDatabase;

function thrownBy(run: () => unknown): unknown {
  try {
    run();
  } catch (err) {
    return err;
  }
  throw new Error("expected a throw");
}

let db: FakeDb;
const saved = globalThis.indexedDB;
beforeEach(() => {
  db = new FakeDb();
  globalThis.indexedDB = {
    open: () => {
      const req: Record<string, unknown> = { result: db };
      queueMicrotask(() => (req.onsuccess as () => void)());
      return req;
    },
  } as unknown as IDBFactory;
});
afterEach(() => {
  globalThis.indexedDB = saved;
});

describe("idbConnect", () => {
  it("names a connection the browser closed (report-1795442130-96l08u)", async () => {
    const lost: ConnectionClosedByBrowserError[] = [];
    const conn = await idbConnect("stores", ["entries"], (e) => lost.push(e));
    conn.transaction("entries");
    db.forciblyClose();
    const thrown = thrownBy(() => conn.transaction("entries", "readwrite"));
    expect(thrown).toBeInstanceOf(ConnectionClosedByBrowserError);
    expect((thrown as Error).cause).toBeInstanceOf(DOMException);
    // Heard once, at the first sign; the later close event adds nothing.
    expect(lost).toEqual([thrown as ConnectionClosedByBrowserError]);
    await new Promise((r) => setTimeout(r, 1));
    expect(lost).toHaveLength(1);
    // A boot cut short by it is declined as an interruption, not a crash.
    expect(isClosedByBrowser(new Error("boot failed", { cause: thrown }))).toBe(
      true,
    );
    expect(new BootInterruptedError(thrown).refusal).toEqual({
      kind: "interrupted",
      cause:
        "[host-storage] the browser closed IndexedDB stores under this worker (it was never closed here)",
    });
  });

  it("hears a close with no transaction pending (a host serving, idle)", async () => {
    const lost: ConnectionClosedByBrowserError[] = [];
    await idbConnect("stores", ["entries"], (e) => lost.push(e));
    db.forciblyClose();
    await new Promise((r) => setTimeout(r, 1));
    expect(lost).toHaveLength(1);
    expect(lost[0]!.loss).toBe("closed");
  });

  it("gives a connection up on a versionchange, so the other context is not blocked", async () => {
    const lost: ConnectionClosedByBrowserError[] = [];
    const conn = await idbConnect("stores", ["entries"], (e) => lost.push(e));
    db.versionChange();
    expect(db.closePending).toBe(true);
    expect(lost.map((e) => e.loss)).toEqual(["versionchange"]);
    // Closed here, but not by its holder: still the browser's doing.
    const thrown = thrownBy(() => conn.transaction("entries"));
    expect(thrown).toBeInstanceOf(ConnectionClosedByBrowserError);
    expect(isClosedByBrowser(thrown)).toBe(true);
  });

  it("leaves a use after its own close as the caller's bug", async () => {
    const lost: unknown[] = [];
    const conn = await idbConnect("stores", ["entries"], (e) => lost.push(e));
    conn.close();
    const thrown = thrownBy(() => conn.transaction("entries"));
    expect(thrown).toBeInstanceOf(DOMException);
    expect(isClosedByBrowser(thrown)).toBe(false);
    db.versionChange();
    expect(lost).toEqual([]);
  });
});

describe("watchConnection", () => {
  it("types a close on a connection someone else holds and calls (PGlite's IDBFS, report-1796577235-yiii8t)", () => {
    const lost: ConnectionClosedByBrowserError[] = [];
    const idbfs = asDb(db);
    watchConnection(idbfs, "/pglite/equin-host--demo--db", (e) => lost.push(e));
    // Watched once, however often IDBFS hands the cached connection back.
    watchConnection(idbfs, "/pglite/equin-host--demo--db", (e) => lost.push(e));
    db.forciblyClose();
    // IDBFS's sync calls the connection's own `transaction`.
    const thrown = thrownBy(() => idbfs.transaction(["FILE_DATA"], "readonly"));
    expect(thrown).toBeInstanceOf(ConnectionClosedByBrowserError);
    expect((thrown as Error).message).toContain("/pglite/equin-host--demo--db");
    expect(lost).toHaveLength(1);
  });

  it("leaves the holder's own close (IDBFS.quit) as the holder's", () => {
    const lost: unknown[] = [];
    const idbfs = asDb(db);
    watchConnection(idbfs, "/pglite/x", (e) => lost.push(e));
    idbfs.close();
    expect(thrownBy(() => idbfs.transaction(["FILE_DATA"]))).toBeInstanceOf(
      DOMException,
    );
    expect(lost).toEqual([]);
  });
});
