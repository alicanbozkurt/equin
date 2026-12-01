import { useCallback, useEffect, useSyncExternalStore } from "react";
import type { PhoneActionOpenState } from "../slots";

/**
 * The id of the action whose own open state (`PhoneActions.Action` `open`)
 * says its sheet is open — the first in slot order — or null. Read live, so
 * code that opens the thing the action stands for (`openWish()`) opens its
 * sheet.
 */
export function useExternallyOpenAction(
  actions: readonly { id: string; open?: PhoneActionOpenState | undefined }[],
): string | null {
  const subscribe = useCallback(
    (listener: () => void) => {
      const offs = actions.map((a) => a.open?.subscribe(listener));
      return () => {
        for (const off of offs) off?.();
      };
    },
    [actions],
  );
  const read = () => actions.find((a) => a.open?.isOpen())?.id ?? null;
  return useSyncExternalStore(subscribe, read, read);
}

/**
 * Presents every action of `shown` that keeps its open state outside the
 * button (`PhoneActionOpenState.present`), for as long as it is in the list:
 * the actions whose sheet the button would draw were they open. Memoize
 * `shown` — a new list releases and presents again.
 */
export function usePresentOpenActions(
  shown: readonly { open?: PhoneActionOpenState | undefined }[],
): void {
  useEffect(() => {
    const releases = shown.flatMap((a) => (a.open ? [a.open.present()] : []));
    return () => {
      for (const release of releases) release();
    };
  }, [shown]);
}
