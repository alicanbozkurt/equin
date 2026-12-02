import { useEffect } from "react";
import { useSurfaceTabId } from "@plugins/primitives/plugins/scope/plugins/surface-id/web";
import { useLatestRef } from "@plugins/primitives/plugins/latest-ref/web";
import { backClaims } from "./page-claims";

/**
 * While `active`, the next press of Back (Android's system Back, the
 * browser's Back, a back swipe) runs `onBack` instead of navigating — the
 * way an Android app closes its sheet or leaves selection mode first. One
 * press per claim: the most recent active claim of the focused tab takes it;
 * a claim still active after its `onBack` takes the next press too.
 *
 * `active` is the caller's decision: a phone sheet while it is open, touch
 * selection mode while anything is selected. A claim in a tab that is not
 * focused (kept mounted in the background) never takes Back.
 */
export function useClaimBack(active: boolean, onBack: () => void): void {
  const tabId = useSurfaceTabId();
  const onBackRef = useLatestRef(onBack);
  useEffect(() => {
    if (!active) return;
    return backClaims().add({ tabId, onBack: () => onBackRef.current() });
  }, [active, tabId, onBackRef]);
}
