import { eq, isNull } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { implementMachine } from "@plugins/infra/plugins/endpoints/machine";
import { addressDomainOf, mailAvatarKey, wantMailAvatars } from "../../core";
import { _mailAvatars, _mailAvatarSync } from "../../server";
import { mailAvatarsResolveJob, SYNC_ID } from "./resolve";
import { mailAvatarsSyncContactsJob } from "./sync";

/**
 * Records `addresses` as wanted (a row with `checked_at` null; an address
 * already known is left) and starts their resolution.
 */
export async function wantAvatars(addresses: readonly string[]): Promise<void> {
  const keys = [...new Set(addresses.map(mailAvatarKey))].filter(
    (k) => addressDomainOf(k) !== null,
  );
  if (keys.length === 0) return;
  const inserted = await db
    .insert(_mailAvatars)
    .values(keys.map((id) => ({ id })))
    .onConflictDoNothing()
    .returning({ id: _mailAvatars.id });
  if (inserted.length === 0) return;
  await startResolving();
}

/**
 * Starts the work on wanted addresses: the contacts sync first when it never
 * synced (or had no token — it may have one now), which resolves them after;
 * else the resolve drain.
 */
async function startResolving(): Promise<void> {
  const [sync] = await db
    .select({ outcome: _mailAvatarSync.outcome })
    .from(_mailAvatarSync)
    .where(eq(_mailAvatarSync.sync, SYNC_ID));
  if (sync?.outcome !== "synced") await mailAvatarsSyncContactsJob.enqueue({});
  else await mailAvatarsResolveJob.enqueue({});
}

/**
 * At boot: addresses left wanted (a drain or sync that died, a restart
 * mid-run) are started again — nothing else would ask for them, as the
 * browser asks only for addresses with no row.
 */
export async function resumeWanted(): Promise<void> {
  const [pending] = await db
    .select({ id: _mailAvatars.id })
    .from(_mailAvatars)
    .where(isNull(_mailAvatars.checkedAt))
    .limit(1);
  if (pending !== undefined) await startResolving();
}

export const handleWantMailAvatars = implementMachine(
  wantMailAvatars,
  async ({ body }) => {
    await wantAvatars(body.addresses);
  },
);
