import type { ReactNode } from "react";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

// Local part `MediaPill` (surface parts, kind "local-part").
//
// Why no shared part fits: a caption pill lying ON a photo (a count, a
// credit, an owner mark) is leaf work — `Badge` is its eventual home, but
// `Badge` has no on-media look (a scrim behind white text, a light chip) and
// pads a step wider. The design doc leaves leaf work to its own tasks.

/** `scrim`: white text on a dark veil. `light`: dark text on a white chip. */
export type MediaPillLook = "scrim" | "light";

const LOOK_CLASS: Record<MediaPillLook, string> = {
  scrim: "bg-black/55 text-white backdrop-blur-sm",
  light: "bg-white/90 text-black",
};

/** A caption pill on a photo. */
export function MediaPill({
  look,
  children,
}: {
  look: MediaPillLook;
  children: ReactNode;
}): ReactNode {
  return (
    <span className={cn("rounded-full px-xs text-caption", LOOK_CLASS[look])}>
      {children}
    </span>
  );
}

/** A caption pill on a photo that is a button (the hero's "1 / n"). */
export function MediaPillButton({
  label,
  onClick,
  children,
}: {
  /** Its accessible name. */
  label: string;
  onClick: () => void;
  children: ReactNode;
}): ReactNode {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="rounded-full bg-black/45 px-xs py-2xs text-caption text-white backdrop-blur-sm hover:bg-black/60"
    >
      {children}
    </button>
  );
}
