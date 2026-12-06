import { z } from "zod";
import { awakeTimeoutSignal } from "@plugins/packages/plugins/deadline/core";
import { mailAvatarKey } from "../../core";

/**
 * Google's People API, read: the user's contacts (`people/me/connections`)
 * and other contacts (`otherContacts` — people they wrote to), as one index
 * of address → photo URL. Every body is zod-parsed at the fetch boundary.
 */
const PEOPLE_API = "https://people.googleapis.com/v1";
/** The API's largest page for both lists. */
const PAGE_SIZE = 1000;
/**
 * The most pages one list is read to: 100,000 people. Past it the sync
 * throws — an account with more is not one this index was sized for.
 */
const MAX_PAGES = 100;

const PersonSchema = z.object({
  emailAddresses: z
    .array(
      z.object({
        value: z.string().optional(),
        metadata: z.object({ primary: z.boolean().optional() }).optional(),
      }),
    )
    .optional(),
  photos: z
    .array(
      z.object({
        url: z.string(),
        default: z.boolean().optional(),
        metadata: z.object({ primary: z.boolean().optional() }).optional(),
      }),
    )
    .optional(),
});
export type Person = z.infer<typeof PersonSchema>;

const ConnectionsPageSchema = z.object({
  connections: z.array(PersonSchema).optional(),
  nextPageToken: z.string().optional(),
});
const OtherContactsPageSchema = z.object({
  otherContacts: z.array(PersonSchema).optional(),
  nextPageToken: z.string().optional(),
});

/** The People API refused the token (401): the caller asks for a fresh one. */
export class PeopleUnauthorizedError extends Error {
  constructor(readonly token: string) {
    super("the People API refused the access token (401)");
    this.name = "PeopleUnauthorizedError";
  }
}

/**
 * The person's own photo: a non-default one, the primary first. Google's
 * lettered placeholder (`default: true`) is no picture.
 */
export function personPhoto(person: Person): string | null {
  const own = (person.photos ?? []).filter((p) => p.default !== true);
  const primary = own.find((p) => p.metadata?.primary === true);
  return (primary ?? own[0])?.url ?? null;
}

/**
 * Adds each person's addresses with their photo to `index` (address key →
 * URL). An address already in it keeps its photo: the caller adds contacts
 * before other contacts, so a contact's own card wins.
 */
export function addContactPhotos(
  index: Map<string, string>,
  people: readonly Person[],
): void {
  for (const person of people) {
    const url = personPhoto(person);
    if (url === null) continue;
    for (const email of person.emailAddresses ?? []) {
      if (email.value === undefined || !email.value.includes("@")) continue;
      const key = mailAvatarKey(email.value);
      if (!index.has(key)) index.set(key, url);
    }
  }
}

/**
 * A Google photo URL asking for a `px`-pixel square: Google sizes its photo
 * URLs by an `=s<n>` suffix (with optional `-c`-style options after it). A URL
 * with no such suffix is left as it is.
 */
export function photoUrlAtSize(url: string, px: number): string {
  return url.replace(/=s\d+((?:-[a-z0-9]+)*)$/i, `=s${px}$1`);
}

/** The whole People index: contacts first, then other contacts. */
export async function readContactsIndex(
  token: string,
): Promise<Map<string, string>> {
  const index = new Map<string, string>();
  addContactPhotos(
    index,
    await readAllPages(
      token,
      "people/me/connections",
      { personFields: "emailAddresses,photos" },
      (body) => {
        const page = ConnectionsPageSchema.parse(body);
        return { people: page.connections ?? [], next: page.nextPageToken };
      },
    ),
  );
  addContactPhotos(
    index,
    await readAllPages(
      token,
      "otherContacts",
      { readMask: "emailAddresses,photos" },
      (body) => {
        const page = OtherContactsPageSchema.parse(body);
        return { people: page.otherContacts ?? [], next: page.nextPageToken };
      },
    ),
  );
  return index;
}

async function readAllPages(
  token: string,
  path: string,
  params: Record<string, string>,
  parse: (body: unknown) => { people: Person[]; next: string | undefined },
): Promise<Person[]> {
  const people: Person[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < MAX_PAGES; page++) {
    const query = new URLSearchParams({
      ...params,
      pageSize: String(PAGE_SIZE),
      ...(pageToken === undefined ? {} : { pageToken }),
    });
    const res = await fetch(`${PEOPLE_API}/${path}?${query}`, {
      headers: { authorization: `Bearer ${token}` },
      signal: awakeTimeoutSignal(30_000),
    });
    if (res.status === 401) throw new PeopleUnauthorizedError(token);
    if (!res.ok)
      throw new Error(
        `People API ${path} answered ${res.status}: ${(await res.text()).slice(0, 300)}`,
      );
    const { people: more, next } = parse(await res.json());
    people.push(...more);
    if (next === undefined) return people;
    pageToken = next;
  }
  throw new Error(
    `People API ${path}: more than ${MAX_PAGES} pages of ${PAGE_SIZE} people`,
  );
}
