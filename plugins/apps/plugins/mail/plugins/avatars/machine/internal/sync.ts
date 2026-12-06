import { z } from "zod";
import { getTokenFromCentral } from "@plugins/auth/server";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { CONTACTS_SCOPES } from "../../core";
import { PeopleUnauthorizedError, readContactsIndex } from "./people";
import {
  mailAvatarsResolveJob,
  recordSync,
  replaceContactsIndex,
} from "./resolve";

/** No People index here, and why: no consent for the scopes, or a checkout central hands no contacts token. */
type NoToken = "needs-consent" | "checkout-refused";

/**
 * A contacts-scoped Google token, or why there is none as a normal state;
 * any other failure throws.
 */
async function contactsToken(
  refused?: string,
): Promise<{ kind: "token"; token: string } | { kind: NoToken }> {
  const res = await getTokenFromCentral({
    providerId: "google",
    scopes: [...CONTACTS_SCOPES],
    refused,
  });
  if (res.ok) return { kind: "token", token: res.accessToken };
  if (res.needsConsent) return { kind: "needs-consent" };
  // An agent worktree, which central hands no token its checkout access
  // does not name (auth CLAUDE.md, "Checkout access"): BIMI still runs.
  if (res.code === "checkout-refused") return { kind: "checkout-refused" };
  throw new Error(`Google contacts token: ${res.message}`);
}

/** The People index, asking for a fresh token once when the API refuses one. */
async function readIndex(
  token: string,
): Promise<Map<string, string> | NoToken> {
  try {
    return await readContactsIndex(token);
  } catch (err) {
    if (!(err instanceof PeopleUnauthorizedError)) throw err;
    const fresh = await contactsToken(err.token);
    if (fresh.kind !== "token") return fresh.kind;
    return await readContactsIndex(fresh.token);
  }
}

/**
 * One contacts sync: the People index replaced (no token — no consent for
 * the contacts scopes, or a worktree central refuses — recorded so, the
 * index left as it was: a normal state, the BIMI half still runs), then the
 * wanted addresses resolved.
 */
async function syncContacts(): Promise<void> {
  const token = await contactsToken();
  const index =
    token.kind === "token" ? await readIndex(token.token) : token.kind;
  if (typeof index === "string") {
    await recordSync(index);
  } else {
    await replaceContactsIndex(index);
    await recordSync("synced");
  }
  await mailAvatarsResolveJob.enqueue({});
}

export const mailAvatarsSyncContactsJob = defineJob({
  name: "mail.avatars.sync-contacts",
  description:
    "Reads which of the user's Google contacts and other contacts have a photo, so Mail draws the people they know by their picture.",
  // A few People API pages, 30 s bound each.
  hold: "seconds",
  input: z.object({}),
  event: z.never(),
  dedup: "singleton",
  // Daily on main (contacts have no change signal Mail can hear); a worktree
  // syncs when its Mail first wants a picture.
  schedule: { cron: "23 4 * * *" },
  run: syncContacts,
});
