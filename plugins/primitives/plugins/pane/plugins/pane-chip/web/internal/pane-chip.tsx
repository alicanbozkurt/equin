import { afterOpen as withAfterOpen } from "@plugins/primitives/plugins/link-gesture/core";
import {
  LinkChip,
  type LinkChipProps,
} from "@plugins/primitives/plugins/css/plugins/link-chip/web";
import {
  usePaneToggle,
  type PaneTarget,
} from "@plugins/primitives/plugins/pane/web";

/**
 * `LinkChip`'s props with the pane as data in place of an `activation`.
 * (An intersection, not `Omit`: `LinkChipProps` carries an index signature for
 * its passthrough, and `Omit` over one collapses every named prop.)
 */
export type PaneChipProps = LinkChipProps & {
  /** Never: the chip's click is its `target`, opened through the toggle. */
  activation?: never;
  /** The pane the chip opens as a column beside the surface holding it. */
  target: PaneTarget;
  /** Run after a plain click opened (or closed) it — closing the popover it sits in. */
  afterOpen?: () => void;
};

/**
 * The chip that opens a pane beside the text holding it. It takes the pane as
 * DATA and opens it through `usePaneToggle` itself, so every chip that opens a
 * pane behaves alike, and none can skip a part of it:
 *
 * - marked current (`aria-current`, the current paint) while its pane and
 *   params stand beside the caller;
 * - a second click closes that pane;
 * - ⌘/middle-click opens the pane on its own in a new browser tab.
 *
 * Before it, a chip built its own `LinkChip activation={openPane.to(…, {
 * mode: "push" })}`, which opens the same column but has none of the three —
 * and half the chips were written that way.
 */
export function PaneChip({ target, afterOpen, ...rest }: PaneChipProps) {
  const link = usePaneToggle()(target);
  return (
    <LinkChip
      {...rest}
      activation={afterOpen ? withAfterOpen(link, afterOpen) : link}
    />
  );
}
