import type { ReactNode } from "react";
import { type FileRendererProps } from "@plugins/primitives/plugins/file-viewer/web";
import {
  fileTextUnavailableMessage,
  useFileText,
} from "@plugins/infra/plugins/paths/plugins/file-systems/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { Placeholder } from "@plugins/primitives/plugins/css/plugins/placeholder/web";
import { PaneMessage } from "@plugins/primitives/plugins/pane/web";
import { Card } from "@plugins/primitives/plugins/css/plugins/card/web";
import {
  FirstLine,
  Inset,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import {
  SectionLabel,
  Text,
} from "@plugins/primitives/plugins/css/plugins/text/web";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { yieldClass } from "@plugins/primitives/plugins/css/plugins/yield/web";
import { symbol, type IconRef } from "@plugins/ui/plugins/icons/core";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import type { DateFormatter } from "@plugins/fields/plugins/date/plugins/format/core";
import { NewTabButton } from "@plugins/primitives/plugins/link-gesture/plugins/new-tab/web";
import {
  describeDay,
  googleCalendarLinkOf,
  describeRecurrence,
  describeWhen,
  parseIcs,
  type IcsCalendar,
  type IcsEvent,
  type IcsPerson,
} from "../../core";

const whenIcon = symbol("schedule");
const repeatIcon = symbol("repeat");
const placeIcon = symbol("location-on");
const organizerIcon = symbol("person");
const guestsIcon = symbol("group");
const notesIcon = symbol("notes");

/**
 * An iCalendar file as the events in it: one card per event — its title,
 * when (in the reader's zone, and in the event's own when that reads
 * differently), how often, where, who organises it and who is invited, and
 * its notes, and Add to Google Calendar (its prefilled new event, saved by
 * the user there). No RSVP. The Code tab is the file as written.
 */
export function CalendarView({ file }: FileRendererProps) {
  const state = useFileText(file);
  const fmt = useDateFormatter();

  if (state.kind === "loading") {
    return (
      <PaneMessage>
        <Loading />
      </PaneMessage>
    );
  }
  if (state.kind === "unavailable" || state.kind === "error") {
    return (
      <PaneMessage>
        <Placeholder tone="error">
          {state.kind === "unavailable"
            ? fileTextUnavailableMessage(state)
            : state.message || "Failed to load file."}
        </Placeholder>
      </PaneMessage>
    );
  }

  const parsed = parseIcs(state.content);
  if (!parsed.ok) {
    return (
      <PaneMessage>
        <Placeholder tone="error">
          Not a calendar file this viewer can read: {parsed.error}
        </Placeholder>
      </PaneMessage>
    );
  }
  if (parsed.calendar.events.length === 0) {
    return (
      <PaneMessage>
        <Placeholder>No events in this calendar file.</Placeholder>
      </PaneMessage>
    );
  }
  // The reader's own zone: what every time here is shown in first.
  const viewerZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return (
    <Inset pad="lg">
      <Stack gap="lg">
        {parsed.calendar.events.map((event, i) => (
          <EventCard
            key={i}
            event={event}
            method={parsed.calendar.method}
            fmt={fmt}
            viewerZone={viewerZone}
          />
        ))}
      </Stack>
    </Inset>
  );
}

/** What the file asks of its reader, as a word above the title. */
function kindOf(event: IcsEvent, method: IcsCalendar["method"]): string | null {
  if (method === "CANCEL" || event.status === "CANCELLED") return "Cancelled";
  if (method === "REPLY") return "Reply";
  if (method === "REQUEST") return "Invitation";
  if (event.status === "TENTATIVE") return "Tentative";
  return null;
}

function EventCard({
  event,
  method,
  fmt,
  viewerZone,
}: {
  event: IcsEvent;
  method: IcsCalendar["method"];
  fmt: DateFormatter;
  viewerZone: string;
}) {
  const kind = kindOf(event, method);
  const when = describeWhen(event.start, event.end, fmt, viewerZone);
  const cancelled = kind === "Cancelled";
  return (
    <Card>
      <Stack gap="md">
        <Stack gap="2xs">
          {kind && (
            <Text variant="eyebrow" tone={cancelled ? "destructive" : "muted"}>
              {kind}
            </Text>
          )}
          <Text
            as="h2"
            variant="heading"
            className={cancelled ? "line-through" : undefined}
          >
            {event.summary ?? "Untitled event"}
          </Text>
        </Stack>
        <Row icon={whenIcon}>
          <Text variant="body">{when.primary}</Text>
          {when.secondary && (
            <Text variant="caption" tone="muted">
              {when.secondary}
            </Text>
          )}
          {event.recurrenceId && (
            <Text variant="caption" tone="muted">
              Changes the occurrence of{" "}
              {describeDay(event.recurrenceId, fmt, viewerZone)}
            </Text>
          )}
        </Row>
        {event.recurrence && (
          <Row icon={repeatIcon}>
            <Text variant="body">
              {describeRecurrence(event.recurrence, (t) =>
                describeDay(t, fmt, viewerZone),
              )}
            </Text>
          </Row>
        )}
        {event.location && (
          <Row icon={placeIcon}>
            <Text variant="body" className="break-words">
              {event.location}
            </Text>
          </Row>
        )}
        {event.organizer && (
          <Row icon={organizerIcon}>
            <SectionLabel>Organizer</SectionLabel>
            <Person person={event.organizer} />
          </Row>
        )}
        {event.attendees.length > 0 && (
          <Row icon={guestsIcon}>
            <SectionLabel>
              {event.attendees.length === 1
                ? "1 guest"
                : `${event.attendees.length} guests`}
            </SectionLabel>
            {event.attendees.map((a, i) => (
              <Person key={i} person={a} />
            ))}
          </Row>
        )}
        {event.description && (
          <Row icon={notesIcon}>
            <Text variant="body" className="whitespace-pre-wrap break-words">
              {event.description}
            </Text>
          </Row>
        )}
        {kind !== "Cancelled" && kind !== "Reply" && (
          <AddToGoogleCalendar event={event} />
        )}
      </Stack>
    </Card>
  );
}

/**
 * The event as Google Calendar's prefilled new event, in a new tab — nothing
 * is written until the user saves it there. Not offered for a cancellation
 * or a reply (nothing to add), and disabled, saying why, when its time
 * cannot be said exactly.
 */
function AddToGoogleCalendar({ event }: { event: IcsEvent }) {
  const link = googleCalendarLinkOf(event);
  return (
    <Stack direction="row" gap="sm" align="center" wrap>
      <NewTabButton variant="outline" href={link.ok ? link.url : undefined}>
        Add to Google Calendar
      </NewTabButton>
      {!link.ok && (
        <Text variant="caption" tone="muted">
          Can't add it: {link.reason}.
        </Text>
      )}
    </Stack>
  );
}

/** A leading icon seated on the first line of the text beside it. */
function Row({ icon, children }: { icon: IconRef; children: ReactNode }) {
  return (
    <Stack direction="row" gap="sm" align="start">
      <FirstLine variant="body">
        <Text tone="muted">
          <Icon icon={icon} />
        </Text>
      </FirstLine>
      <Stack gap="2xs" className={yieldClass("x")}>
        {children}
      </Stack>
    </Stack>
  );
}

const PARTSTAT: Record<string, string> = {
  ACCEPTED: "Accepted",
  DECLINED: "Declined",
  TENTATIVE: "Maybe",
  "NEEDS-ACTION": "Not answered",
  DELEGATED: "Delegated",
};

function Person({ person }: { person: IcsPerson }) {
  const status = person.status ? PARTSTAT[person.status] : undefined;
  const notes = [
    person.role === "OPT-PARTICIPANT" ? "optional" : null,
    person.role === "CHAIR" ? "chair" : null,
    status,
  ].filter((n): n is string => !!n);
  return (
    <Text variant="body" className="break-words">
      {person.name ?? person.email ?? "Unnamed"}
      {person.name && person.email && (
        <Text tone="muted"> {`<${person.email}>`}</Text>
      )}
      {notes.length > 0 && <Text tone="faint"> · {notes.join(" · ")}</Text>}
    </Text>
  );
}
