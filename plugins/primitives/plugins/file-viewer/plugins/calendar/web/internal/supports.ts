import {
  type FileFormat,
  isFileOfFormat,
} from "@plugins/primitives/plugins/file-viewer/core";
import type { FileSource } from "@plugins/infra/plugins/paths/plugins/file-systems/core";

/**
 * iCalendar: `.ics` (RFC 5545) and the older `.ical` / `.ifb` (free/busy), or
 * a part declared `text/calendar` — how Outlook and Google send an invite,
 * often with no file name at all.
 */
const CALENDAR: FileFormat = {
  extensions: new Set(["ics", "ical", "ifb"]),
  contentTypes: new Set(["text/calendar"]),
};

export function supportsCalendar(file: FileSource): "native" | false {
  return isFileOfFormat(file, CALENDAR) ? "native" : false;
}
