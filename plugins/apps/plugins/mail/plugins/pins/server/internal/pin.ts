import { and, eq } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import type { MailMark } from "../../core";
import { _mailPins } from "./tables";

/**
 * Sets (or clears) one mark of a thread of the account Mail reads, and
 * redraws its rows. A row left with neither mark is deleted.
 */
export async function setMark(
  threadId: string,
  mark: MailMark,
  on: boolean,
): Promise<void> {
  const accountId = await mailCache.accountId();
  const key = and(
    eq(_mailPins.accountId, accountId),
    eq(_mailPins.threadId, threadId),
  );
  if (on) {
    await db
      .insert(_mailPins)
      .values({
        accountId,
        threadId,
        locked: mark === "locked",
        pinned: mark === "pinned",
      })
      .onConflictDoUpdate({
        target: [_mailPins.accountId, _mailPins.threadId],
        set: { [mark]: true },
      });
  } else {
    await db
      .update(_mailPins)
      .set({ [mark]: false })
      .where(key);
    await db
      .delete(_mailPins)
      .where(
        and(key, eq(_mailPins.locked, false), eq(_mailPins.pinned, false)),
      );
  }
  mailCache.derivedChanged([threadId]);
}
