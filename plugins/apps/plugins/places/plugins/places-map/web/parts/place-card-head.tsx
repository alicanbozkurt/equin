import type { ReactElement, ReactNode } from "react";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Rigid } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { DROP_HEAD_PX } from "../components/place-drop";

// Local part `PlaceCardHead` (surface parts, kind "local-part").
//
// Why no shared part fits: where the card has a hero above the head (not in
// a phone's sheet), the head is drawn OVER the foot of it — the pin's head,
// scaled up, stands half on the hero, which the part draws itself — and the
// card's name starts beside it, level with the hero's edge. A panel's media
// is one block and its body starts under it; no part overlaps the two, and
// the overlap is geometry in px of the drop's own size.

/** How much larger than the map's pin the head is drawn. */
const HERO_SCALE = 1.9;

/**
 * The head of a place card: `drop` (the pin's head, `DROP_HEAD_PX` square)
 * scaled up, and the card's name and facts beside it. `standsOn` is the media
 * the head is drawn under (the hero): the drop stands half on it. With none
 * (a phone's sheet, where the name leads and the hero follows) the drop sits
 * whole inside the head's own box: there is nothing above it to stand on,
 * and half of it would be cut by whatever edge is there (the sheet's top).
 * It keeps the card pad at its sides (`--pad-card`): the text edge of the card-skin panel's body
 * under it, whatever a theme sets that pad to. `trailing` ends the head's
 * line, level with the name (a sheet's Close).
 */
export function PlaceCardHead({
  standsOn,
  drop,
  trailing,
  children,
}: {
  standsOn: ReactElement | null;
  drop: ReactNode;
  trailing?: ReactNode;
  children: ReactNode;
}): ReactNode {
  const room = (DROP_HEAD_PX * (HERO_SCALE - 1)) / 2;
  return (
    <>
      {standsOn}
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
            // Standing half on the media, else the scaled drop's top on the
            // head's own top edge.
            marginTop: standsOn === null ? room : -(DROP_HEAD_PX / 2),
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
    </>
  );
}
