// ── A browser host's worker entry, end to end ───────────────────────────────
//
// What every host root (`bin/browser-host.ts`) does around its own boot, in one
// place: take the pages' ends (a SharedWorker's connections, or a dedicated
// worker's own port), open and declare the storage, boot on it, record it
// booted, and wire Reset and the handoff to a newer build. The root keeps only
// its policy: the storage it asks for — a demo's starts from the snapshot its
// build took, a local app's empty — and what it tells the person about a boot.

import {
  retireLockName,
  serveHost,
  type HostBooted,
  type HostMemoryOnly,
  type PortEnd,
  type HostServerError,
  type ServedHost,
} from "@plugins/framework/plugins/browser-server/core";
import { isSuspensionAbort } from "@plugins/primitives/plugins/dom/plugins/indexed-db-failure/core";
import { BootInterruptedError, isClosedByBrowser } from "./errors";
import { declareHostStorage } from "./host-storage";
import {
  openHostStorage,
  type HostStorageOrigin,
  type HostStorageStart,
  type OpenedHostStorage,
} from "./open";

/** The worker's global scope, as much of it as this needs. */
export interface WorkerScope extends PortEnd {
  addEventListener(
    type: "message" | "connect",
    listener: (event: MessageEvent) => void,
  ): void;
  close(): void;
  /** A SharedWorker's name (what its pages connect by); a dedicated worker's, unused. */
  readonly name: string;
  /** The worker's script URL: which build it runs (content-addressed). */
  readonly location: { readonly href: string };
}

export type BrowserHostStorage =
  | { kind: "memory" }
  | {
      kind: "persistent";
      name: string;
      migrations: readonly string[];
      /** The snapshot a fresh storage starts from (and the app's policy for data from an older one). */
      start?: HostStorageStart;
    };

function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function originLabel(origin: HostStorageOrigin): string {
  switch (origin.kind) {
    case "stored":
      return "stored";
    case "empty":
      return "empty";
    case "snapshot":
      return origin.replacedOutdated
        ? "snapshot (replacing data from an older one)"
        : "snapshot";
  }
}

function memoryOnlyLabel(memoryOnly: HostMemoryOnly): string {
  switch (memoryOnly.why) {
    case "no-web-locks":
      return "no Web Locks in this worker";
    case "storage-unavailable":
      return `the browser would not open its IndexedDB: ${memoryOnly.error}`;
  }
}

/** The report of a storage the browser would not open, as a server error the page files. */
function storageUnavailableError(
  spec: BrowserHostStorage,
  memoryOnly: Extract<HostMemoryOnly, { why: "storage-unavailable" }>,
): HostServerError {
  const name = spec.kind === "persistent" ? spec.name : "memory";
  return {
    message: `[host-storage] ${name}: the browser would not open its IndexedDB storage (${memoryOnly.error}), so the host keeps its data in memory for this visit only`,
    stack: null,
    errorType: "HostStorageUnavailable",
    // The browser's error name: a quota is not a broken backing store.
    scope: memoryOnly.error.split(":")[0] ?? null,
  };
}

/** The report of a leftover database deleted at open (`open.ts`), as a server error the page files. */
function leftoverError(
  spec: BrowserHostStorage,
  leftover: { database: string },
): HostServerError {
  const name = spec.kind === "persistent" ? spec.name : "memory";
  return {
    message: `[host-storage] ${name}: the browser kept ${leftover.database} but lost the stores' database that records it, so it was deleted and the host started fresh`,
    stack: null,
    errorType: "HostStorageLeftover",
    scope: null,
  };
}

/**
 * Serve the host in this worker: every page end — each connection when it runs
 * as a SharedWorker (`"onconnect" in self`), else the worker's own port — gets
 * the host `boot` returns, booted on the `storage` declared before it runs.
 * `boot` sees where the storage's data comes from (`origin`). A page's Reset
 * wipes the storage and ends the worker (the pages reconnect to a fresh one).
 * When the same host already serves the storage as another SharedWorker, this
 * one declines (`{ kind: "join", worker }`) and its pages connect to that one;
 * another build claiming the storage ends serving here first (`updated`).
 *
 * As a SharedWorker, the host outlives its last tab (the page starts it with
 * `extendedLifetime`) and retires once no page holds it: every request
 * finished, the storage closed — everything flushed to IndexedDB, its lock
 * released — then the worker (`serveHost`'s `retire`).
 */
export function serveBrowserHost(opts: {
  scope: WorkerScope;
  storage: BrowserHostStorage;
  boot: (storage: OpenedHostStorage) => Promise<HostBooted>;
}): void {
  // The worker's clock starts when it is created: what passed before its
  // entry ran is fetching and evaluating the worker's module graph.
  const scriptMs = Math.round(performance.now());
  const { scope } = opts;
  const shared = "onconnect" in scope;
  let storage: OpenedHostStorage | null = null;
  const openAndBoot = async (): Promise<HostBooted> => {
    const opening = performance.now();
    storage = await openHostStorage(
      opts.storage.kind === "memory"
        ? opts.storage
        : {
            ...opts.storage,
            // A tab of the same host joins this one (`ownership.ts`): only
            // a SharedWorker can be joined, by its name.
            identity: {
              build: scope.location.href,
              worker: shared ? scope.name : null,
            },
            onSuperseded: async (why) => served.end(why),
          },
    );
    declareHostStorage(storage);
    const openedMs = Math.round(performance.now() - opening);
    const opened = storage;
    try {
      // The browser taking a connection away ends the boot at once: work on
      // the lost storage may never settle (Chromium fails its requests and
      // never aborts their transactions), and nothing it wrote can be kept.
      const booting = opts.boot(opened);
      const first = await Promise.race([
        booting.then((host) => ({ kind: "booted" as const, host })),
        opened.lost.then((err) => ({ kind: "lost" as const, err })),
      ]);
      if (first.kind === "lost") {
        // The boot left behind still settles, failing on the lost storage
        // (or, in Chromium, never): that end is the loss's, thrown below.
        booting.then(
          () => {},
          (late: unknown) =>
            console.warn(
              "[host-storage] the boot left behind on a lost storage ended:",
              late,
            ),
        );
        throw first.err;
      }
      const { host } = first;
      await storage.booted();
      // The browser may take a connection away while the host serves (iOS
      // reclaims a backgrounded page's storage process; the site's data
      // cleared): nothing it writes from then on can be kept, so it stops
      // serving — `storage-lost`, which its pages follow to a fresh worker,
      // opening the storage again. Taken away mid-boot, it ends at once.
      void opened.lost.then(() => served.end("storage-lost"));
      const { memoryOnly, leftover } = opened;
      // What this worker's storage has to say beside the host's own errors:
      // the browser's refusal is not a fault of this code, nor is a database
      // it kept without its record, but a visitor who loses their changes is
      // one to count — each reported once per worker, as what it is.
      const storageErrors: HostServerError[] = [
        ...(memoryOnly?.why === "storage-unavailable"
          ? [storageUnavailableError(opts.storage, memoryOnly)]
          : []),
        ...(leftover === null ? [] : [leftoverError(opts.storage, leftover)]),
      ];
      // The boot report says where the data came from, what loading the
      // worker's own code cost, and what opening the storage cost (a
      // snapshot's load included) before the graph booted.
      return {
        ...host,
        boot: {
          ...host.boot,
          stages: [
            { name: "script", ms: scriptMs },
            { name: "storage", ms: openedMs },
            ...host.boot.stages,
          ],
          // A persistent storage opened in memory (`open.ts`): said in the
          // label, and to the page, which tells the visitor.
          data:
            (memoryOnly === null
              ? originLabel(storage.origin)
              : `${originLabel(storage.origin)}, in memory (${memoryOnlyLabel(memoryOnly)})`) +
            (leftover === null
              ? ""
              : ` (after deleting ${leftover.database}, which nothing recorded)`),
          ...(memoryOnly === null ? {} : { memoryOnly }),
          createdAt: performance.timeOrigin,
        },
        errors:
          storageErrors.length === 0
            ? host.errors
            : (forward) => {
                for (const e of storageErrors) forward(e);
                host.errors(forward);
              },
      };
    } catch (err) {
      // A host that cannot boot holds the storage for nothing: release it,
      // so another tab (or a fixed build) can open it. A close that fails
      // too (a write the same cause cut short) must not hide why the boot
      // ended: it is thrown with the boot's error as its cause, which the
      // classifiers below read through, and its message leads with the
      // boot's — the page's report carries the message, not the cause chain
      // (report-1796222117-lqruoe named only the close's).
      try {
        await storage.close();
      } catch (closeErr) {
        throw new Error(
          `[host-storage] the boot failed: ${messageOf(err)} — and closing its storage then failed too: ${messageOf(closeErr)}`,
          { cause: err },
        );
      }
      throw err;
    }
  };
  const served: ServedHost = serveHost({
    accept(serve) {
      if (shared) {
        scope.addEventListener("connect", (event: MessageEvent) => {
          const port = event.ports[0]!;
          serve(port);
          // `addEventListener` alone does not start a MessagePort.
          port.start();
        });
      } else {
        serve(scope);
      }
    },
    async boot() {
      try {
        return await openAndBoot();
      } catch (err) {
        // The browser cut the boot's IndexedDB work short — it suspended the
        // page mid-boot (an upgrade, a transaction aborted), or closed the
        // storage's connection under it: not a fault — the page boots a
        // fresh worker, which opens a connection of its own.
        // A failure while the storage is lost is the loss's, whatever the
        // browser failed it with (a request in flight fails `AbortError`,
        // which says nothing of why).
        if (
          isSuspensionAbort(err) ||
          isClosedByBrowser(err) ||
          storage?.lostError != null
        ) {
          throw new BootInterruptedError(err, storage?.lostError ?? null);
        }
        throw err;
      }
    },
    async reset() {
      if (storage === null) {
        throw new Error("[host-storage] reset before the storage opened");
      }
      await storage.wipe();
    },
    // A dedicated worker closes here, whatever ended it (its page starts
    // another, or shows why); a SharedWorker retires instead, under its
    // retire lock.
    onEnded: () => {
      if (!shared) scope.close();
    },
    retire: shared
      ? {
          lock: retireLockName(scope.name),
          async run() {
            try {
              // Everything flushed, then the lock released: the next worker
              // opens what this one wrote.
              await storage?.close();
            } catch (err) {
              // A storage the browser took away cannot be flushed: what it
              // last kept is what the next worker opens. Already said (the
              // host ended `storage-lost`, its pages reported it).
              if (!isClosedByBrowser(err) && storage?.lostError == null)
                throw err;
              console.warn(
                "[host-storage] closing the storage after the browser took it away:",
                err,
              );
            } finally {
              scope.close();
            }
          },
        }
      : undefined,
  });
}
