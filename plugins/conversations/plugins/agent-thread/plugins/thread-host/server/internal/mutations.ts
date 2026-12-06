import { tasksThreadHost } from "./tables";

/** The app whose side chat the task is, or `null` for an ordinary agent's task. */
export async function getTaskThreadHost(
  taskId: string,
): Promise<string | null> {
  const row = await tasksThreadHost.get(taskId);
  return row ? row.sideChatOf : null;
}

// Upsert the host; `null` deletes the row (an ordinary agent's task has none).
export async function setTaskThreadHost(
  taskId: string,
  host: string | null,
): Promise<void> {
  if (host === null) await tasksThreadHost.delete(taskId);
  else await tasksThreadHost.upsert(taskId, { sideChatOf: host });
}

// A hand-off's successor is the same run continued: still the host's side chat.
export async function carryTaskThreadHost(
  fromTaskId: string,
  toTaskId: string,
): Promise<void> {
  await setTaskThreadHost(toTaskId, await getTaskThreadHost(fromTaskId));
}
