/**
 * The Google scopes sender pictures read the People API with: the user's
 * contacts, and their "other contacts" (people they wrote to, auto-saved by
 * Gmail) — read only.
 */
export const CONTACTS_SCOPES = [
  "https://www.googleapis.com/auth/contacts.readonly",
  "https://www.googleapis.com/auth/contacts.other.readonly",
] as const;
