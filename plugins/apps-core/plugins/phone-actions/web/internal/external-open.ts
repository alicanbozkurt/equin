import { useCallback, useSyncExternalStore } from "react";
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
