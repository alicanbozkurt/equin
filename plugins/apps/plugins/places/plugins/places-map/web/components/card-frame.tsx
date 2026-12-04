import type { ComponentProps, ReactNode, Ref } from "react";
import { clipClasses } from "@plugins/primitives/plugins/css/plugins/clip/web";
import { fillClasses } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Part } from "@plugins/primitives/plugins/css/plugins/surface-parts/web";
import { Surface } from "@plugins/primitives/plugins/css/plugins/surface/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { cardWidthProps } from "./place-photos";

/** A floating card's width — the screen also reads it, to keep pins out from under it. */
export const PLACE_CARD_WIDTH = "340px";

/** The side panel's width — its list, its gallery, and a card drilled into it. */
export const PANEL_WIDTH = "372px";

/**
 * Where a place's card is drawn:
 *
 * - `floating` — its own overlay card on the right of the map, closed by its
 *   Close button (the side panel is hidden);
 * - `panel` — drilled into the side panel, in the panel's own card: `back`
 *   leads it (the content of its header bar: the way back to the list it was
 *   opened from), and there is no Close — Back is it.
 * - `sheet` — on a phone, in a bottom sheet over the map: the sheet is its
 *   surface and the screen's width is its width; closed by its Close (or by
 *   dragging the sheet down).
 */
export type CardFrame =
  { kind: "floating" } | { kind: "panel"; back: ReactNode } | { kind: "sheet" };

function OverlayCard(props: Omit<ComponentProps<typeof Surface>, "level">) {
  return <Surface level="overlay" {...props} />;
}

/**
 * A place's card in its frame, as a card-skin `Part.Panel`: `media` (the
 * hero, and what stands on it) at the top of the scrolling body, the card's
 * content on the card's text edge, `footer` staying under it. Floating, it is
 * its own overlay surface as tall as its content; in the panel, the panel's
 * card is the surface and the card fills it under its Back bar.
 *
 * `photos` is the card's photos panel, when open: its header (Back to the
 * card) and its body replace the card's own. In EVERY frame the card glides
 * from its frame's width to the photos panel's (`cardWidthProps`: one
 * element, so the width animates) — derived here, once, so no frame can draw
 * a card that jumps. Drilled into the side panel, the panel's card hugs it
 * and widens with it (leftwards: the panel is pinned to the right edge). The
 * map's uncovered area keeps the resting width, like the floating card's: the
 * photos panel is a transient overlay, and re-measuring would move the
 * camera's padding under the user while they browse photos.
 */
export function PlaceCardShell({
  ref,
  frame,
  photos,
  media,
  footer,
  children,
}: {
  ref?: Ref<HTMLElement>;
  frame: CardFrame;
  photos: { header: ReactNode; body: ReactNode } | null;
  media: ReactNode;
  footer: ReactNode;
  children: ReactNode;
}): ReactNode {
  const clip = clipClasses({ axis: "both", fill: false });
  const width = cardWidthProps(
    frame.kind === "floating" ? PLACE_CARD_WIDTH : PANEL_WIDTH,
    photos !== null,
  );
  // In a sheet the sheet is the surface and the scroller: the card spans it,
  // photos panel included, as tall as its content.
  const box =
    frame.kind === "sheet"
      ? { className: "w-full", style: undefined }
      : {
          className: cn(
            frame.kind === "floating"
              ? "pointer-events-auto max-h-full"
              : fillClasses("y"),
            clip,
            width.className,
          ),
          style: width.style,
        };
  return (
    <Stack
      ref={ref}
      gap="none"
      as={frame.kind === "floating" ? OverlayCard : "div"}
      className={box.className}
      style={box.style}
    >
      {photos !== null ? (
        <Part.Panel header={photos.header}>
          <Part.Full>{photos.body}</Part.Full>
        </Part.Panel>
      ) : (
        <Part.Panel
          skin="card"
          header={frame.kind === "panel" ? frame.back : undefined}
          media={media}
          footer={footer}
        >
          {children}
        </Part.Panel>
      )}
    </Stack>
  );
}

/**
 * The side panel's box (the surface's `asideEnd`, whose card is the surface):
 * the panel's width, filling the card's height. What stands in it is a
 * `Part.Panel`, or a place's card (`PlaceCardShell`, which sizes itself).
 * As a phone's `sheet` of results it spans the sheet instead.
 */
export function PanelHost({
  form = "card",
  children,
}: {
  form?: "card" | "sheet";
  children: ReactNode;
}): ReactNode {
  return (
    <Stack
      gap="none"
      className={cn(fillClasses("y"), form === "sheet" && "w-full")}
      style={form === "sheet" ? undefined : { width: PANEL_WIDTH }}
    >
      {children}
    </Stack>
  );
}
