import type { ReactNode } from "react";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import type { PaintClass } from "@plugins/primitives/plugins/css/plugins/badge/core";
import {
  STATUS_TONE_BADGE,
  type StatusTone,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import type { Passthrough } from "@plugins/primitives/plugins/passthrough/core";

/**
 * How a header chip is coloured: a status TONE (the status chip — its fill and
 * text are the tone's badge variant, its border the text colour at 30%), or a
 * raw `PaintClass` carrying fill, text and border for a chip that is not a
 * status (the neutral `chip` / `subtle` roles of the model and track chips).
 * A union, so a chip cannot be both or neither.
 */
export type HeaderChipPaint =
  | { tone: StatusTone; colorClass?: never }
  | { colorClass: PaintClass; tone?: never };

/**
 * A chip in the conversation header (the model chip, the status chip): a
 * bordered pill whose shape is the header-chip pad tokens (`padChipHeader*`,
 * defaulting to the regular chip's pad) and whose words are the `tag` role —
 * pinned here (`text-tag font-tag`) so the chip keeps the full tag rung even
 * where the ambient control density would step a `Badge` to its compact rung.
 *
 * Its colour is a {@link HeaderChipPaint}; the shape is not the caller's.
 * `as="button"` makes it interactive (a popover trigger): `ref` and the rest of
 * the passthrough land on the chip itself, as on a `Badge`.
 */
export function HeaderChip({
  tone,
  colorClass,
  as,
  className,
  children,
  ...rest
}: HeaderChipPaint & {
  as?: "span" | "button";
  /** Extras beside the colour (a dashed border for an unverified status). */
  className?: string;
  children: ReactNode;
} & Passthrough) {
  const paint =
    tone !== undefined
      ? { variant: STATUS_TONE_BADGE[tone] }
      : { colorClass: colorClass };
  return (
    <Badge
      shape="pill"
      as={as}
      {...paint}
      className={cn(
        "border p-chip-header text-tag font-tag",
        tone !== undefined && "border-current/30",
        as === "button" && "hover:opacity-80",
        className,
      )}
      {...rest}
    >
      {children}
    </Badge>
  );
}
