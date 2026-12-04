import { eq } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { _handBacks } from "./tables";

/** When `conversationId` last handed its run back, null: never. */
export async function latestHandBackAt(
  conversationId: string,
): Promise<Date | null> {
  const [row] = await db
    .select({ at: _handBacks.handedBackAt })
    .from(_handBacks)
    .where(eq(_handBacks.conversationId, conversationId));
  return row?.at ?? null;
}
