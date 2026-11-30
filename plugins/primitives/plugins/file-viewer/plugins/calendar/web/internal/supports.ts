import { fileExtension } from "@plugins/primitives/plugins/file-viewer/core";

/** iCalendar's extensions: `.ics` (RFC 5545) and the older `.ical` / `.ifb` (free/busy). */
const CALENDAR_EXT = new Set(["ics", "ical", "ifb"]);

export function supportsCalendar(path: string): "native" | false {
  return CALENDAR_EXT.has(fileExtension(path)) ? "native" : false;
}
