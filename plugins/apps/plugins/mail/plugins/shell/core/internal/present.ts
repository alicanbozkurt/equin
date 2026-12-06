/**
 * How Mail says who and when — pure, shared by the thread list and the reader,
 * so both (and their tests) read one answer.
 */

import type { DateFormatter } from "@plugins/fields/plugins/date/plugins/format/core";
import { nameWords } from "@plugins/apps/plugins/mail/plugins/avatars/core";

/** A person as a row names them: their first name, else their address's local part. */
export function shortName(p: { name: string | null; address: string }): string {
  const first = nameWords(p.name)[0];
  if (first !== undefined) return first;
  return p.address.split("@")[0] ?? p.address;
}

/** Text as one line: every run of whitespace (a snippet's line breaks and padding) one space. */
export function oneLine(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/** A person in full: their name, else their address. */
export function fullName(p: { name: string | null; address: string }): string {
  const name = (p.name ?? "").trim();
  return name !== "" ? name : p.address;
}

/**
 * When a thread's latest message came, the way a mail list says it: the time
 * today, "Yesterday", the weekday within the week, else the day and month
 * (and the year when it is not this one).
 */
export function listTime(at: Date, now: Date, fmt: DateFormatter): string {
  const day = (d: Date) =>
    new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((day(now) - day(at)) / 86_400_000);
  if (days <= 0) return fmt.time(at);
  if (days === 1) return "Yesterday";
  if (days < 7) return fmt.weekday(at, "short");
  return fmt.date(at, { now });
}
