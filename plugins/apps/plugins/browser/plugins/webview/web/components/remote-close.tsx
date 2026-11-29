import { useRef } from "react";
import {
  ENGINE_WS_PATH,
  HostEventSchema,
  type ClientMessage,
} from "@plugins/apps/plugins/browser/plugins/engine/core";
import { useReconnectingWebSocket } from "@plugins/primitives/plugins/networking/web";

/**
 * Delivers one closed tab's `close` to the host: a short socket that attaches
 * to the page and closes it, then calls `onDelivered` — whose owner drops the
 * key (which unmounts this, closing the socket). Renders nothing.
 *
 * Its own socket rather than the tab's because the closed tab is usually not
 * the one streaming (and a closed active tab's socket is gone with its
 * canvas). The protocol speaks to a page only after `attach`, so this attaches
 * first — with a 1×1 viewport, the page is about to go.
 *
 * Delivered means the host ended the socket, never that this side sent: the
 * host closes a page's socket once the page is gone (and the relay closes it
 * when there is no host, so no page either). Hanging up right after sending
 * lost the close — the relay drops what a client sent before its host socket
 * opened, and the host skips queued messages of a socket that has closed — so
 * the page lived on for its 30-minute orphan deadline.
 */
export function RemoteClose({
  pageKey,
  onDelivered,
}: {
  pageKey: string;
  onDelivered: (key: string) => void;
}) {
  const opened = useRef(false);
  useReconnectingWebSocket({
    path: ENGINE_WS_PATH,
    onOpen(socket) {
      opened.current = true;
      const attach: ClientMessage = {
        t: "attach",
        key: pageKey,
        url: "about:blank",
        viewport: { width: 1, height: 1, dpr: 1 },
      };
      const close: ClientMessage = { t: "close" };
      socket.send(JSON.stringify(attach));
      socket.send(JSON.stringify(close));
    },
    onStatusChange(status) {
      // Ended after it opened: the host is done with the page. A reconnect
      // would attach again, recreating the page this closed.
      if (opened.current && status !== "open") onDelivered(pageKey);
    },
    onMessage(ev) {
      if (typeof ev.data !== "string") return; // a frame of the 1×1 page
      const event = HostEventSchema.parse(JSON.parse(ev.data));
      if (event.t !== "error") return;
      // The host could not close it: let go (the page keeps its orphan
      // deadline) and say so.
      onDelivered(pageKey);
      throw new Error(
        `RemoteClose: the engine host failed to close page ${pageKey}: ${event.message}`,
      );
    },
  });
  return null;
}
