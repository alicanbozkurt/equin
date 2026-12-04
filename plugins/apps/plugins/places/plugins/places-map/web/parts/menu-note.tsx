import type { ReactNode } from "react";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";

// Local part `MenuNote` (surface parts, kind "local-part").
//
// Why no shared part fits: read-only content handed to ANOTHER plugin's menu
// (the tag picker's row menu, through its `rowMenuExtra`). That menu is not a
// part region — it is a dropdown of the menu primitive, whose vocabulary is
// items and labels, not free content — so nothing puts a note on the menu's
// text edge. Goes when the menu is a `Part.Panel`: the note is then loose
// content, on `text` by doing nothing.

/** A read-only note at the foot of a menu, on the edge its items' text keeps. */
export function MenuNote({ children }: { children: ReactNode }): ReactNode {
  return (
    <Stack gap="2xs" className="px-sm py-xs">
      {children}
    </Stack>
  );
}
