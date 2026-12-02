/**
 * The user's own zone: the zone of the host the backend runs on — their
 * computer, or their browser for a browser host (the website's demo). A
 * mail naming no zone means theirs.
 */
export function userZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
