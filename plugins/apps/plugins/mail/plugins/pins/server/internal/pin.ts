import { and, eq } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { _mailPins } from "./tables";

/** Pins (or unpins) a thread of the account Mail reads, and redraws its rows. */
export async function setPin(threadId: string, pinned: boolean): Promise<void> {
  const accountId = await mailCache.accountId();
  if (pinned) {
    await db
      .insert(_mailPins)
      .values({ accountId, threadId })
      .onConflictDoNothing();
  } else {
    await db
      .delete(_mailPins)
      .where(
        and(
          eq(_mailPins.accountId, accountId),
          eq(_mailPins.threadId, threadId),
        ),
      );
  }
  mailCache.derivedChanged([threadId]);
}
