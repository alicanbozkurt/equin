import type { ReactNode, RefObject } from "react";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import {
  KeyboardDock,
  VIEWPORT_INSETS_CLASS,
} from "@plugins/primitives/plugins/dom/plugins/viewport-insets/web";
import {
  cn,
  Sheet,
  SheetContent,
  SheetTitle,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

/**
 * A sub-action's sheet: rises from the bottom edge over a scrim (a tap on it
 * closes the sheet), its top corners rounded, a grabber on top, then the
 * action's own body. ui-kit's `Sheet` at `side="bottom"`, sliding the whole
 * way in rather than its default short fade. It sits on the on-screen
 * keyboard's top edge and pads clear of the home bar (viewport insets).
 */
export function BottomSheet({
  title,
  open,
  onClose,
  finalFocus,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  /** Where focus goes when the sheet closes. */
  finalFocus: RefObject<HTMLElement | null>;
  children: ReactNode;
}) {
  return (
    <Sheet open={open} onOpenChange={(next) => !next && onClose()}>
      <SheetContent
        side="bottom"
        showCloseButton={false}
        finalFocus={finalFocus}
        // Rises with the on-screen keyboard (a Wish being typed stays in
        // view): the viewport insets' --keyboard-inset. Its body is a
        // KeyboardDock, which keeps clear of the home bar while it is down.
        className={cn(
          VIEWPORT_INSETS_CLASS,
          "data-[side=bottom]:bottom-(--keyboard-inset) max-h-[calc(82dvh-var(--keyboard-inset))] gap-none rounded-t-3xl border-t-0 px-lg pt-sm pb-xl duration-300 ease-[cubic-bezier(.2,.8,.2,1)] data-[side=bottom]:data-ending-style:translate-y-[105%] data-[side=bottom]:data-starting-style:translate-y-[105%] data-ending-style:opacity-100 data-starting-style:opacity-100",
        )}
      >
        <SheetTitle className="sr-only">{title}</SheetTitle>
        <KeyboardDock>
        <Stack gap="lg">
          <Center>
            <div
              aria-hidden
              className={cn(
                rigidClass(),
                "h-[5px] w-[38px] rounded-full bg-border",
              )}
            />
          </Center>
          {children}
        </Stack>
        </KeyboardDock>
      </SheetContent>
    </Sheet>
  );
}
