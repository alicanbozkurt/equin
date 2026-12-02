import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { FileViewer } from "@plugins/primitives/plugins/file-viewer/web";
import { CalendarView } from "./components/calendar-view";
import { supportsCalendar } from "./internal/supports";

export default {
  description:
    "Calendar preview for .ics files in any file system, and for a part declared text/calendar whatever its name (a mail's meeting invite, a downloaded event): each event as a card — title, when in the reader's time zone (and the event's own when it differs), recurrence in words, location, organizer, guests with their answers, notes, and Add to Google Calendar (the event as Google Calendar's prefilled new event, in a new tab). No RSVP.",
  contributions: [
    FileViewer.Renderer({
      id: "calendar",
      label: "Event",
      supports: ({ file }) => supportsCalendar(file),
      component: CalendarView,
    }),
  ],
} satisfies PluginDefinition;
