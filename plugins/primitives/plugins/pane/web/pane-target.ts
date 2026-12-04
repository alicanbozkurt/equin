import { useContext, useMemo } from "react";
import type { LinkTarget } from "@plugins/primitives/plugins/link-gesture/core";
import { MissingRouteParamError } from "../core";
import {
  PaneInstanceContext,
  PaneMatchContext,
  openedHereEntry,
  useOpenPane,
  useStoreResolver,
  type AnyPane,
  type PaneObject,
} from "./pane";

/**
 * A pane and its params, as DATA — what an opener names when all it may do is
 * open a column beside the surface holding it (an id chip), never navigate to
 * a whole app or start a fresh route. Built only by {@link paneTarget}, which
 * checks the params against the pane; opened by {@link usePaneToggle}.
 */
export interface PaneTarget {
  readonly pane: AnyPane;
  readonly params: Readonly<Record<string, string>>;
}

/** Name `pane` with `params` (type-checked against the pane's own params). */
export function paneTarget<Params>(
  // Never an app's index pane: a target opens as a column, which an index
  // pane cannot be (its URL has no part of its own).
  pane: PaneObject<Params, any, any, any, false>,
  params: NoInfer<Params>,
): PaneTarget {
  return { pane, params: params as Record<string, string> };
}

/**
 * The toggle for pane targets, bound to the caller's place: for each target,
 * the link that opens it as a column beside the surface holding the caller
 * (`push`) — or closes it, when this surface already has that exact pane and
 * params open. That same test is the link's `current`, so a control drawing
 * it (LinkChip) marks the one whose pane is open.
 *
 * Its `href` — what a ⌘/middle-click opens in a new browser tab, never a
 * close — is the pane EXPANDED, not the column: the new tab has nothing to sit
 * beside, so a copy of the caller's surface with the column added is not what
 * it asked for. See {@link expandedHref} for the destination.
 *
 * Legal outside every surface (global chrome), like `useOpenPane`: there it
 * has opened nothing, so it always opens.
 */
/**
 * The new-tab address of a pane target: what the pane header's Expand would
 * open had the target been opened here, derived from the pane alone — the
 * pane on its own in its home app (`pane.link(home, params)`), the default
 * promote's destination (a cross-app hand-off, or the re-root when the caller
 * already is in that app). `undefined` keeps the column's URL, for a pane:
 *
 * - declaring `chrome.promote: false` — it never stands on its own;
 * - declaring `expand` — its fuller view is another app's, answered by a hook
 *   bound to an OPEN instance (`expand.useTarget` reads what that instance has
 *   open beside it), which a target nobody opened yet cannot run;
 * - whose route needs a param its ancestors carry (the target names only the
 *   pane's own params), so it has no URL of its own.
 */
function expandedHref(target: PaneTarget): string | undefined {
  const internal = target.pane._internal;
  if (!internal.chrome.promote || internal.expand !== undefined)
    return undefined;
  try {
    return target.pane.link(internal.app, target.params);
  } catch (err) {
    if (err instanceof MissingRouteParamError) return undefined;
    throw err;
  }
}

export function usePaneToggle(): (target: PaneTarget) => LinkTarget {
  const openPane = useOpenPane();
  // The store is resolved per click, like `useOpenPane`'s: the surface's own
  // (an embed's included), else the focused tab's.
  const resolveStore = useStoreResolver();
  const match = useContext(PaneMatchContext);
  const selfInstanceId = useContext(PaneInstanceContext);
  return useMemo(
    () => (target) => {
      const opened = openedHereEntry(
        match,
        selfInstanceId,
        target.pane._internal,
      );
      const push = openPane.to(target.pane, target.params, { mode: "push" });
      const current =
        opened !== null && sameParams(opened.params, target.params);
      return {
        current,
        open: (gesture) => {
          if (current) {
            resolveStore().close(
              target.pane._internal,
              opened.instanceId,
              gesture,
            );
          } else {
            push.open(gesture);
          }
        },
        href: () => expandedHref(target) ?? push.href(),
      };
    },
    [openPane, resolveStore, match, selfInstanceId],
  );
}

function sameParams(
  a: Readonly<Record<string, string>>,
  b: Readonly<Record<string, string>>,
): boolean {
  const defined = (r: Readonly<Record<string, string>>) =>
    Object.entries(r).filter(([, v]) => v !== undefined);
  const ea = defined(a);
  const eb = defined(b);
  return ea.length === eb.length && ea.every(([k, v]) => b[k] === v);
}
