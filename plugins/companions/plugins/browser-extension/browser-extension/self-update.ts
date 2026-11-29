/**
 * The shell's self-update, decided by the shell alone.
 *
 * Chrome reads the popup's files from disk on every open, so the popup always
 * runs the build on disk; what can lag is the manifest and the service worker,
 * read only when the extension (re)loads. The popup sees that itself
 * (`runsThisBuild`), so it is the one place that decides to reload — never a
 * value read from elsewhere. (Until 2026-11-29 the page reloaded the extension
 * when the served digest differed from the popup's; on 2026-11-29 it did so
 * with the shell current on disk and in Chrome, closing the popup at open.)
 *
 * Asked once per (loaded manifest, build) pair: if reloading does not bring
 * the manifest on disk in (an extension loaded from another folder), asking
 * again would close the popup on every open.
 */
import { chrome, runsThisBuild, SHELL_BUILD } from "./chrome-api";
import { record } from "./popup-trace";

/** The last pair a reload was asked for, `<loaded manifest>→<build>`. */
const ATTEMPT_KEY = "equin.self-update.attempt";

/** Reload the extension when Chrome runs an older manifest than this build's
 *  (it closes the popup; the next open runs the whole new shell). */
export function reloadIfStale(): void {
  if (runsThisBuild()) return;
  const loaded = chrome.runtime.getManifest().version_name ?? "(none)";
  const attempt = `${loaded}→${SHELL_BUILD}`;
  if (localStorage.getItem(ATTEMPT_KEY) === attempt) {
    record("reload-call", `skipped: already asked for ${attempt}`);
    return;
  }
  localStorage.setItem(ATTEMPT_KEY, attempt);
  record(
    "reload-call",
    `stale manifest ${loaded.slice(0, 12)} → build ${SHELL_BUILD.slice(0, 12)}`,
  );
  chrome.runtime.reload();
}
