import type { PGliteOptions } from "@electric-sql/pglite";

/** PGlite's filesystem contract (not exported by name). */
type Filesystem = NonNullable<PGliteOptions["fs"]>;
type ModuleOptions = Parameters<Filesystem["init"]>[1];
type PostgresModule = Parameters<
  NonNullable<ModuleOptions["preRun"]>[number]
>[0];

/** What this module reads of Emscripten's IDBFS: its connection opener. */
interface Idbfs {
  getDB(name: string, callback: (err: unknown, db?: IDBDatabase) => void): void;
}

function isIdbfs(value: unknown): value is Idbfs {
  return (
    typeof value === "object" &&
    value !== null &&
    "getDB" in value &&
    typeof value.getDB === "function"
  );
}

/**
 * A PGlite IndexedDB filesystem whose every connection is handed to `watch`
 * as IDBFS opens it — the host storage's `watchConnection`, so the browser
 * taking it away is the storage's loss, typed, never a bare
 * `InvalidStateError` out of a sync.
 *
 * Why here: Emscripten's IDBFS opens its database once (`IDBFS.getDB`, every
 * sync), caches the connection for the module's life and listens to none of
 * its events, so a connection the browser closed (WebKit's storage process
 * gone under a backgrounded iOS page) failed every later sync with "Failed to
 * execute 'transaction' on 'IDBDatabase': The database connection is
 * closing" — a demo boot crashed on it (report-1796577235-yiii8t). Wrapped at
 * `getDB`, the one way IDBFS reaches a connection, it holds for every sync
 * whoever runs it (PGlite's own after a query, the storage's flush).
 *
 * Limit (IDBFS's, not this module's): its `reconcile` calls `transaction()`
 * outside any try, so a connection lost between a sync's read of the stored
 * keys and its write throws out of an IndexedDB callback (an uncaught worker
 * error) and that sync never calls back. The loss is still heard first
 * (`watchConnection`), so the host ends and its close flushes nothing.
 */
export class WatchedIdbFs implements Filesystem {
  readonly #inner: Filesystem;
  readonly #watch: (db: IDBDatabase, name: string) => void;

  constructor(
    inner: Filesystem,
    watch: (db: IDBDatabase, name: string) => void,
  ) {
    this.#inner = inner;
    this.#watch = watch;
  }

  init(
    ...[pg, options]: Parameters<Filesystem["init"]>
  ): ReturnType<Filesystem["init"]> {
    return this.#inner.init(pg, {
      ...options,
      preRun: [
        ...(options.preRun ?? []),
        (mod: PostgresModule) => {
          // Typed by PGlite without its `getDB`: checked here, loudly.
          const idbfs: unknown = mod.FS.filesystems.IDBFS;
          if (!isIdbfs(idbfs)) {
            throw new Error(
              "[pglite] Emscripten's FS has no IDBFS.getDB to watch its IndexedDB connections through",
            );
          }
          const getDB = idbfs.getDB.bind(idbfs);
          idbfs.getDB = (name, callback) =>
            getDB(name, (err, db) => {
              // Watching is idempotent: a cached connection is watched once.
              if (db !== undefined) this.#watch(db, name);
              callback(err, db);
            });
        },
      ],
    });
  }

  initialSyncFs(): Promise<void> {
    return this.#inner.initialSyncFs();
  }

  syncToFs(relaxedDurability?: boolean): Promise<void> {
    return this.#inner.syncToFs(relaxedDurability);
  }

  dumpTar(
    ...args: Parameters<Filesystem["dumpTar"]>
  ): ReturnType<Filesystem["dumpTar"]> {
    return this.#inner.dumpTar(...args);
  }

  closeFs(): Promise<void> {
    return this.#inner.closeFs();
  }
}
