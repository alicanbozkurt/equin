import type { NavClickCause } from "../../core";
import { placementOf, type OutboundDeps } from "./outbound";

export interface NavClickDeps {
  /** Only clicks while the address is under the tracker's app count. */
  inScope: () => boolean;
  /** The page path the click is made on. */
  path: () => string;
  /** The innermost registered page section around `el` on `path`, or null. */
  sectionOf: OutboundDeps["sectionOf"];
  /** The wall clock (`Date.now()`). */
  wallNow: () => number;
}

/**
 * The latest click inside the site, kept until the next path change asks
 * whether it caused it (`take`). Back / Forward (`popstate`) `forget` it, so a
 * history move just after a click is never charged to that click.
 */
export interface NavClickCauses {
  record: (cause: NavClickCause) => void;
  forget: () => void;
  /** The latest click, handed out once. */
  take: () => NavClickCause | null;
}

export function createNavClickCauses(): NavClickCauses {
  let latest: NavClickCause | null = null;
  return {
    record: (cause) => {
      latest = cause;
    },
    forget: () => {
      latest = null;
    },
    take: () => {
      const cause = latest;
      latest = null;
      return cause;
    },
  };
}

/**
 * The ONE listener that remembers every plain click inside the site, so the
 * path change it causes records `nav_click` (`tracker.ts`) — a link, a button
 * with link gestures, a whole card: anything that navigates, with nothing to
 * opt in. Most in-site controls are buttons whose destination exists only
 * once clicked (`linkProps`' click-time `href()`), so the click cannot say
 * where it leads; the path change after it does.
 *
 * Delegated on the document in the capture phase, so a handler that stops
 * the event cannot hide it; the placement is read at click time, while the
 * clicked control is still mounted. A modified click (⌘ / Ctrl / Shift / Alt)
 * is not remembered: it opens the destination elsewhere, or keeps this page.
 * Returns the uninstall.
 */
export function watchNavClicks(
  target: Pick<Document, "addEventListener" | "removeEventListener">,
  causes: NavClickCauses,
  deps: NavClickDeps,
): () => void {
  const onClick = (event: MouseEvent) => {
    if (event.button !== 0) return;
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey)
      return;
    if (!deps.inScope()) return;
    const el = event.composedPath().find((n) => n instanceof Element);
    if (el === undefined) return;
    const page = deps.path();
    causes.record({
      page,
      link: placementOf(el, page, deps.sectionOf),
      at: deps.wallNow(),
    });
  };
  target.addEventListener("click", onClick, { capture: true });
  return () => target.removeEventListener("click", onClick, { capture: true });
}
