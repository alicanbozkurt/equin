import {
  createContext,
  useContext,
  type MouseEvent,
  type ReactNode,
} from "react";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import {
  Stack,
  insetClass,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";

/** The menu's state, handed to its entries. */
export interface PhoneMenuState {
  /** The menu is fanned out (the entries are shown). */
  readonly open: boolean;
  close: () => void;
}

export const PhoneMenuContext = createContext<PhoneMenuState | null>(null);

/**
 * Whether the button's menu is open, for a `PhoneActions.Entries`
 * contribution that settles what it offers only where the user can see it.
 * Throws outside the menu.
 */
export function usePhoneMenuOpen(): boolean {
  return usePhoneMenu().open;
}

function usePhoneMenu(): PhoneMenuState {
  const menu = useContext(PhoneMenuContext);
  if (menu === null) {
    throw new Error(
      "Rendered outside the phone action button's menu: render it from a PhoneActions.Entries contribution.",
    );
  }
  return menu;
}

/**
 * One entry of a `PhoneActions.Entries` contribution: `children` (the thing
 * itself, a labelled row — an action bar item in its row form) on the menu's
 * card, one bubble step tall. A tap anywhere in it closes the menu after the
 * entry has handled it, so what the entry opens (its popover, a sheet on a
 * phone) shows over the page, not over the fan.
 *
 * Throws when rendered outside the button's menu: an entry has nowhere else
 * to be. Render nothing at all (not an empty entry) for what is not offered.
 */
export function PhoneMenuEntry({ children }: { children: ReactNode }) {
  const { close } = usePhoneMenu();
  return (
    <Stack
      direction="row"
      gap="none"
      align="center"
      className={cn(
        rigidClass(),
        insetClass({ x: "xsm" }),
        "min-h-[46px] max-w-[min(18rem,calc(100vw-5rem))] rounded-full bg-popover text-popover-foreground shadow-[0_6px_18px_#0008]",
      )}
      onClick={(e: MouseEvent<HTMLElement>) => {
        // Only a tap on the entry itself: a click inside what it opened (a
        // popover, portaled elsewhere) bubbles here through React's tree.
        if (e.currentTarget.contains(e.target as Node)) close();
      }}
    >
      {children}
    </Stack>
  );
}
