import type { ReactNode } from "react";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Rigid } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { DROP_HEAD_PX } from "../components/place-drop";

// Local part `PlaceCardHead` (surface parts, kind "local-part").
//
// Why no shared part fits: the head is drawn OVER the foot of the card's
// media — the pin's head, scaled up, stands half on the hero — and the
// card's name starts beside it, level with the hero's edge. A panel's media
// is one block and its body starts under it; no part overlaps the two, and
// the overlap is geometry in px of the drop's own size.

/** How much larger than the map's pin the head is drawn. */
const HERO_SCALE = 1.9;

/**
 * The head of a place card, placed at the end of the card's media: `drop`
 * (the pin's head, `DROP_HEAD_PX` square) scaled up and standing half on the
 * media above, and the card's name and facts beside it. It keeps the card
 * pad at its sides (`--pad-card`): the text edge of the card-skin panel's body
 * under it, whatever a theme sets that pad to. `trailing` ends the head's
 * line, level with the name (a sheet's Close).
 */
export function PlaceCardHead({
  drop,
  trailing,
  children,
}: {
  drop: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
}): ReactNode {
  const room = (DROP_HEAD_PX * (HERO_SCALE - 1)) / 2;
  return (
    <Stack
      direction="row"
      align="start"
      gap="md"
      style={{ paddingInline: "var(--pad-card)" }}
    >
      <span
        className="relative block"
        style={{
          width: DROP_HEAD_PX,
          height: DROP_HEAD_PX,
          scale: String(HERO_SCALE),
          margin: room,
          marginTop: -(DROP_HEAD_PX / 2),
          filter: "drop-shadow(0 4px 6px rgb(0 0 0 / 0.18))",
        }}
      >
        {drop}
      </span>
      <Fill>
        <Stack gap="2xs" className="pt-sm">
          {children}
        </Stack>
      </Fill>
      {trailing === undefined ? null : (
        <Rigid className="pt-sm">{trailing}</Rigid>
      )}
    </Stack>
  );
}
