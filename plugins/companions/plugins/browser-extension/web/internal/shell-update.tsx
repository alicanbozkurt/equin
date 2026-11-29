import { useEffect } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import { useFetchEndpoint } from "@plugins/infra/plugins/endpoints/web";
import { clientLog } from "@plugins/primitives/plugins/log-channels/web";
import {
  browserExtensionShell,
  recordExtensionOpen,
  type PopupTrace,
} from "../../core";

/**
 * Logs (never acts on) a served shell other than the popup's own build. The
 * popup decides its own update (`browser-extension/self-update.ts`): it runs
 * the build on disk, so a served digest that differs from it is not a reason
 * to reload — on 2026-11-29 acting on one closed the popup at open with the
 * shell current everywhere. Kept as a line on the `browser-extension` channel,
 * which now survives (the popup stays open), so the next such mismatch is
 * explained by its two digests.
 */
export function ShellServedCheck({ shellDigest }: { shellDigest: string }) {
  const shell = useLive(browserExtensionShell);
  const served =
    shell.status === "ready" && shell.data.kind === "built"
      ? shell.data.digest
      : null;
  useEffect(() => {
    if (served === null || served === shellDigest) return;
    clientLog(
      "browser-extension",
      `popup shell ${shellDigest} is not the served ${served} (logged only: the popup updates itself)`,
    );
  }, [served, shellDigest]);
  return null;
}

/** Records that the popup opened (and on which shell), for Settings. */
export function RecordOpen({ shellDigest }: { shellDigest: string }) {
  const fetchEndpoint = useFetchEndpoint();
  useEffect(() => {
    // eslint-disable-next-line endpoints/no-void-fetch-endpoint -- a silent record for Settings: a lost one is redone by the next open, and the popup shows no toasts
    void fetchEndpoint(recordExtensionOpen, {}, { body: { shellDigest } });
  }, [fetchEndpoint, shellDigest]);
  return null;
}

/** A popup's trace on one line: when it opened, on which shell, and each
 *  event as `<ms> <kind> <detail>`. */
export function popupTraceLine(trace: PopupTrace): string {
  const events = trace.events
    .map((e) => `${e.at} ${e.kind}${e.detail === "" ? "" : ` ${e.detail}`}`)
    .join(" · ");
  const last = trace.events.at(-1)?.at ?? 0;
  const plus = trace.shellDigest.indexOf("+");
  const shell =
    trace.shellDigest.slice(0, 12) +
    (plus === -1 ? "" : trace.shellDigest.slice(plus));
  return `previous popup opened ${new Date(trace.openedAt).toISOString()} on shell ${shell}, last event at ${last} ms: ${events}${trace.dropped > 0 ? ` · (+${trace.dropped} more)` : ""}`;
}

/**
 * Logs the previous popup's lifecycle trace (`browser-extension` channel):
 * the shell kept it through the close, which the page inside could not log
 * itself — so a popup Chrome closed at once is explained by the next open.
 */
export function PopupTraceLog({
  lastPopupTrace,
}: {
  lastPopupTrace: () => Promise<PopupTrace | null>;
}) {
  useEffect(() => {
    void lastPopupTrace().then((trace) => {
      if (trace !== null) clientLog("browser-extension", popupTraceLine(trace));
    });
  }, [lastPopupTrace]);
  return null;
}
