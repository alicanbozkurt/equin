import {
  rowPrediction,
  writeRowsAcross,
} from "@plugins/network/plugins/live/plugins/optimistic-mutation/web";
import {
  resourceSendLaneKey,
  type SendLaneKey,
} from "@plugins/network/plugins/live/web";
import type {
  MachineAvailability,
  MachineResult,
} from "@plugins/infra/plugins/endpoints/core";
import {
  closedConversationRow,
  conversationsActive,
  conversationsById,
  conversationsSystem,
} from "../core";

/**
 * The send lane of writes to one conversation: a close and a later Restore
 * of the same conversation leave in the order they were made, while a slow
 * close (its agent stop) holds no other conversation's write behind it.
 */
export function conversationWriteLane(id: string): SendLaneKey {
  return resourceSendLaneKey(conversationsById.key, { id });
}

/**
 * Close a conversation, shown closed on every read at once: the by-id row
 * reads `done` (the server's own close columns, `closedConversationRow`) and
 * the row leaves the live sets — from this call on, before `send` (the
 * endpoint that closes it: Close, Drop & Close, Hold & Close, …) has
 * answered. The ended list's entry is not predicted (a row never enters a
 * read by prediction): the server's push brings it.
 *
 * Resolved, the prediction gives way to the server's rows. Rejected, it is
 * dropped — the conversation reads as it was — and the rejection is the
 * caller's to say (a toast). `send` must reject when the close did not
 * happen: an answer that resolved with "nothing done" would leave the
 * prediction acked over the unchanged row.
 */
export function writeConversationClose<T>(
  id: string,
  send: () => Promise<T>,
): Promise<T> {
  const endedAt = new Date();
  const ids = [id];
  return writeRowsAcross(
    [
      rowPrediction(conversationsById, {
        ids,
        columns: [],
        apply: (row) => closedConversationRow(row, endedAt),
      }),
      rowPrediction(conversationsActive, {
        ids,
        columns: [],
        apply: () => null,
      }),
      rowPrediction(conversationsSystem, {
        ids,
        columns: [],
        apply: () => null,
      }),
    ],
    { lane: conversationWriteLane(id), send },
  );
}

/**
 * A close action as a button holds it: `close(id)` (shown closed at once,
 * see {@link writeConversationClose}; resolves to the endpoint's answer,
 * rejects when it was refused), or — on a host without the computer the
 * agent runs on — why there is none.
 */
export type ConversationCloser<T> =
  | { available: true; close: (id: string) => Promise<T> }
  | { available: false; message: string };

/**
 * The closer of one close endpoint (a desktop-only write: its answer is a
 * `MachineResult`), for the plugin owning the endpoint to hand out — the
 * endpoint itself stays in that plugin's `shared/`, so no other surface can
 * send a close that skips the prediction. An `unavailable` answer rejects
 * (nothing was closed), so the prediction is dropped.
 */
export function conversationCloser<T>(
  availability: MachineAvailability,
  send: (id: string) => Promise<MachineResult<T>>,
): ConversationCloser<T> {
  if (!availability.available) return availability;
  return {
    available: true,
    close: (id) =>
      writeConversationClose(id, async () => {
        const result = await send(id);
        if (result.kind === "unavailable") throw new Error(result.message);
        return result.value;
      }),
  };
}
