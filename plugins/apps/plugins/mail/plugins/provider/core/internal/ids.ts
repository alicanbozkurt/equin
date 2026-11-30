import { defineIdKind, UUID_BODY, type IdOf } from "@plugins/ids/core";

// The contract's ids. Each is a string a provider mints and only the
// provider reads; the brand keeps one kind from being passed as another.
//
// A thread's id is the exception: it is public — the URL, the row key, an
// inline chip — so it is an id kind, `thread-<the provider's id>`. A provider
// adds the prefix at its own edge (and strips it before calling its API); the
// rest of the app holds only the prefixed id.

/**
 * A mail thread: `thread-<provider thread id>`. Its body is the closed list of
 * every provider's thread-id grammar — a new provider adds its own here:
 * - gmail — 12–16 lowercase hex (a 64-bit id; Gmail drops leading zeros);
 * - local — a uuid.
 *
 * A bare Gmail id (the URLs from before this kind) upgrades through
 * `key` / `parse`.
 */
export const threadIdKind = defineIdKind({
  prefix: "thread",
  label: "Mail thread",
  shape: "external",
  body: `[0-9a-f]{12,16}|${UUID_BODY}`,
  legacyBareBody: true,
});

declare const mailBrand: unique symbol;
type Branded<B extends string> = string & { readonly [mailBrand]: B };

/** A mail thread's id: `thread-<provider id>` ({@link threadIdKind}). */
export type ThreadId = IdOf<typeof threadIdKind>;
export type MessageId = Branded<"MessageId">;
export type DraftId = Branded<"DraftId">;
/** A mailbox: `role:<role>` for a role mailbox, else the provider's own id. */
export type MailboxId = Branded<"MailboxId">;
/** The account's change cursor (Gmail historyId, JMAP state, IMAP modseq). Opaque. */
export type ChangeCursor = Branded<"ChangeCursor">;
/** A thread's version: moves whenever anything in the thread changes. Opaque. */
export type ThreadVersion = Branded<"ThreadVersion">;
/** Where a provider's list left off, inside one fill. Opaque, short-lived. */
export type ListCursor = Branded<"ListCursor">;
/** A compiled query, as only the provider that compiled it reads it. */
export type ProviderQuery = Branded<"ProviderQuery">;

export const messageId = (s: string) => s as MessageId;
export const draftId = (s: string) => s as DraftId;
export const changeCursor = (s: string) => s as ChangeCursor;
export const threadVersion = (s: string) => s as ThreadVersion;
export const listCursor = (s: string) => s as ListCursor;
/** A query read back from storage, as `compileQuery` once produced it. */
export const providerQuery = (s: string) => s as ProviderQuery;
