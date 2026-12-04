import type { ComponentProps, ReactNode } from "react";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import {
  cn,
  Textarea,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

// Local part `TintedNote` (surface parts, kind "local-part").
//
// Why no shared part fits: `Part.Callout` has a closed list of status tones
// (info, success, warning, error) and one size (a bordered box padded sm /
// md). These notes wear an accent of the app's own — the note slip's warm
// paper, the page overlay's accent, Sonnet's primary wash — are borderless
// but for the slip, and sit a step tighter, inside a card's text column.

/** Whose words the note carries, which decides its wash. */
export type TintedNoteTone = "slip" | "page" | "pick";

const TONE_CLASS: Record<TintedNoteTone, string> = {
  // The user's own note: a warm slip.
  slip: "rounded-lg border border-warning/30 bg-warning/10",
  // A page's note, in the overlay accent (`place-palette`'s `--place-overlay`).
  page: "rounded-md bg-(--place-overlay)/10",
  // Sonnet's words on a pick.
  pick: "rounded-md bg-primary/10 text-primary-text",
};

/**
 * A washed note inside a card's text column: an icon line (`lead`: icon and
 * words on one row) or a stack of lines. `dense` is the one-line form a
 * result card carries.
 */
export function TintedNote({
  tone,
  lead = false,
  dense = false,
  children,
}: {
  tone: TintedNoteTone;
  /** Lay the children out as one row (an icon, then the words). */
  lead?: boolean;
  dense?: boolean;
  children: ReactNode;
}): ReactNode {
  return (
    <Stack
      direction={lead ? "row" : undefined}
      align={lead ? "start" : undefined}
      gap="xs"
      className={cn(TONE_CLASS[tone], "px-sm", dense ? "py-2xs" : "py-xs")}
    >
      {children}
    </Stack>
  );
}

/** `Omit<T, "className">` over each member of a union of props. */
type WithoutClassName<T> = T extends unknown ? Omit<T, "className"> : never;

/**
 * The field of a note slip: a text area that is only its text — no box, no
 * inset of its own — so the slip around it is the one surface.
 */
export function TintedNoteField(
  props: WithoutClassName<ComponentProps<typeof Textarea>>,
): ReactNode {
  return (
    <Textarea
      {...props}
      className="min-h-0 resize-none border-transparent bg-transparent p-none shadow-none focus-visible:ring-0"
    />
  );
}
