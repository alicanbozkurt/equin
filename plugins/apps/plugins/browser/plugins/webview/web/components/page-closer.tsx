import { useSyncExternalStore } from "react";
import { useTransport } from "@plugins/primitives/plugins/networking/web";
import { RemoteClose } from "./remote-close";

/**
 * Remote pages to close whose own surface is already gone — a web-page pane
 * closed with its pages (apps/browser/page-pane). Delivered by
 * {@link RemotePageCloser} at the page's root, which outlives every surface.
 */
// eslint-disable-next-line scoped-store/no-module-mutable-store -- page-global by design: closes for the ONE engine host, queued by surfaces that are unmounting and delivered by the one closer at the page root.
let queued: readonly string[] = [];
const listeners = new Set<() => void>();

function setQueued(next: readonly string[]): void {
  queued = next;
  for (const listener of listeners) listener();
}

/**
 * Tell the engine host to close the pages `keys` now, from a surface that is
 * about to unmount (its own sockets go with it). A key already queued is not
 * queued twice.
 */
export function closeRemotePages(keys: readonly string[]): void {
  const fresh = keys.filter((k) => !queued.includes(k));
  if (fresh.length > 0) setQueued([...queued, ...fresh]);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const snapshot = () => queued;

const delivered = (key: string) => setQueued(queued.filter((k) => k !== key));

/** Delivers every queued close ({@link closeRemotePages}). Renders nothing. */
export function RemotePageCloser() {
  const keys = useSyncExternalStore(subscribe, snapshot, snapshot);
  // No remote page was ever made under a transport no URL reaches.
  const { servesUrls } = useTransport();
  if (!servesUrls) return null;
  return keys.map((key) => (
    <RemoteClose key={key} pageKey={key} onDelivered={delivered} />
  ));
}
