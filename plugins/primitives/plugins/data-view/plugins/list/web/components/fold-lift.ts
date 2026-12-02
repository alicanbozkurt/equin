import type { CSSProperties } from "react";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

/**
 * How an open fold row stands out (the bundles of prototype
 * proto-1790119804-gjtv): the open group lifts off the list as a card of its
 * own — wider than the rows by a step on each side, a step of room above and
 * below, rounded all round and on a deeper shadow — while its neighbours
 * round the corners it leaves. Margin, corners and shadow move together over
 * 180 ms (`ease`); with reduced motion they change at once.
 */
export const FOLD_LIFT_MOTION =
  "transition-[margin,border-radius,box-shadow,border-color] duration-[180ms] ease-[ease] motion-reduce:transition-none";

/** The lift's margins: a step out on each side, a step of room above and below. */
export function foldLiftStyle(lifted: boolean): CSSProperties {
  return lifted
    ? {
        marginBlock: "var(--space-md)",
        marginInline: "calc(-1 * var(--space-md))",
      }
    : { marginBlock: 0, marginInline: 0 };
}

/** A lifted group's paint over its card: above its neighbours, deeper shadow. */
export function foldLiftClass(lifted: boolean): string {
  return cn(FOLD_LIFT_MOTION, lifted && "relative z-raised shadow-md");
}
