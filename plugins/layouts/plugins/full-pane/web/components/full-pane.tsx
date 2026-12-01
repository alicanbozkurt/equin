import { useMemo, useRef, useState, type ContextType } from "react";
import { DeferredRouteFallback } from "@plugins/layouts/plugins/route-fallback/web";
import { PluginErrorBoundary } from "@plugins/primitives/plugins/error-boundary/web";
import { useSwipe } from "@plugins/primitives/plugins/dom/plugins/gestures/web";
import {
  useIsInstalledWindow,
  useIsPhone,
} from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import {
  PLAIN_GESTURE,
  type Gesture,
} from "@plugins/primitives/plugins/link-gesture/core";
import { prefersReducedMotion } from "@plugins/primitives/plugins/css/plugins/motion/web";
import {
  PaneBox,
  PaneInstance,
  PaneLayoutContext,
  paneOwnerFor,
  usePaneMatch,
} from "@plugins/primitives/plugins/pane/web";
import { UiRegion } from "@plugins/primitives/plugins/ui-context/web";

type Back = ((gesture: Gesture) => void) | null;

/** How long a released swipe takes to spring back. */
const SPRING_BACK_MS = 200;

/**
 * Full-surface layout renderer: paints only the **active pane**
 * (`match.panes.at(-1)`) filling the whole surface — no columns, no
 * ancestors. The screen-stack navigation model: the active pane *is* the
 * screen, and a pane with a parent leads its header with Back (its ancestors
 * are off screen) rather than a ×.
 *
 * It is also the phone's stack (`useIsPhone()`): Miller columns hand a phone
 * here, so every app on a phone shows one pane at a time. In a stack Back is
 * named after where it goes ("‹ Tasks") and — in an installed app's window
 * only — a swipe in from the left edge runs that same Back, the pane following
 * the finger. Not in a browser tab: there the browser's own edge swipe already
 * goes back (a pane open is a history entry), and Safari's cannot be
 * cancelled, so a second swipe of ours would compete with it on every Back.
 *
 * Pure consumer of the surface's route match: `PaneSurfaceProvider` resolves it
 * once for the whole surface (`PaneMatchContext`), so this renderer neither
 * syncs the registry nor provides the context — it only paints.
 */
export function FullPane() {
  const match = usePaneMatch();
  const stack = useIsPhone();
  const installed = useIsInstalledWindow();
  // The Back the pane's header shows, published by its PaneChrome.
  const [back, setBack] = useState<{ run: Back }>({ run: null });
  // A full-pane surface is the only column, so it IS both the surface start
  // and end edge — its header hosts the sidebar toggle and reserves the
  // floating-action-bar safe area. There is no maximize/drag here.
  const layout = useMemo(
    () => ({
      onDoubleClickHeader: () => {},
      atSurfaceStart: true,
      atSurfaceEnd: true,
      ancestorsHidden: true,
      stack,
      publishBack: (run: Back) => setBack({ run }),
    }),
    [stack],
  );
  const box = useRef<HTMLDivElement>(null);
  const follow = (offset: number) => {
    const el = box.current;
    if (!el) return;
    el.style.transition = "none";
    el.style.translate = `${Math.max(0, offset)}px 0`;
  };
  const rest = () => {
    const el = box.current;
    if (!el) return;
    el.style.transition = prefersReducedMotion()
      ? "none"
      : `translate ${SPRING_BACK_MS}ms ease-out`;
    el.style.translate = "";
  };
  useSwipe(box, {
    edge: "left",
    enabled: stack && installed && back.run !== null,
    onMove: follow,
    onSwipe: () => {
      // The pane that comes back replaces this one: drop the drag at once.
      const el = box.current;
      if (el) {
        el.style.transition = "none";
        el.style.translate = "";
      }
      // A finger's swipe carries no modifier keys: there is no gesture to read.
      // eslint-disable-next-line link-gesture/no-dropped-gesture -- a touch swipe has no ⌘/⌥/middle-click form
      back.run?.(PLAIN_GESTURE);
    },
    onCancel: rest,
  });
  // Active pane = last entry.
  const active = match?.panes?.at(-1);
  // No active pane. On a cold deep-link the target pane's plugin may still be
  // loading in the deferred tier, so show a loading placeholder while that is in
  // progress; once deferred loading settles this falls back to null (a real
  // no-match). See route-fallback for the full rationale.
  // The swipe's element: one box for the renderer's life, around whichever
  // pane is active. A pane's own box is replaced when the pane changes (the
  // boundary below is keyed by it), and the swipe stays bound to the element
  // it started on — a box per pane would leave it on a detached one.
  return (
    <div ref={box} className="h-full min-h-0">
      {active ? (
        <ActivePane active={active} layout={layout} />
      ) : (
        <DeferredRouteFallback />
      )}
    </div>
  );
}

function ActivePane({
  active,
  layout,
}: {
  active: NonNullable<ReturnType<typeof usePaneMatch>>["panes"][number];
  layout: NonNullable<ContextType<typeof PaneLayoutContext>>;
}) {
  return (
    <PaneInstance entry={active}>
      <PaneLayoutContext.Provider value={layout}>
        {/* The active pane as a named lineage region, so a picked element
            reports the pane that contains it AND the plugin that owns it. No
            `label`: a full-pane surface paints exactly one pane, so there are no
            siblings to disambiguate. */}
        <UiRegion
          kind="pane"
          id={active.pane.id}
          pluginId={paneOwnerFor(active.pane)}
        >
          {/* Keyed by the pane: a crash belongs to the pane that threw, so
              moving to another pane gives it a fresh boundary — never the
              last pane's error relabelled with this one's id. (A different
              pane is a different component, so the key remounts nothing that
              would have stayed.) */}
          <PluginErrorBoundary
            key={active.pane.id}
            slot="layouts.full-pane"
            label={active.pane.id}
          >
            {/* `PaneBox` is the pane's own box: it stamps the pane id and the
                home app's theme scope on the element AND forwards both across
                portals, so popovers opened from this pane still report their
                containing pane and keep its theme. `data-pane-id` is a separate,
                load-bearing DOM convention with its own readers (render-loop
                attribution, overscroll-hint, e2e) — the region marker above is
                additive alongside it, not a replacement. This renderer owns only
                the box's size: a full-surface pane fills its host. */}
            <PaneBox
              pane={active.pane}
              params={active.params}
              className="h-full min-h-0"
            />
          </PluginErrorBoundary>
        </UiRegion>
      </PaneLayoutContext.Provider>
    </PaneInstance>
  );
}
