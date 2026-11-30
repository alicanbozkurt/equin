/** The first prompt of the conversation continuing `taskId` in place: the
 * task's own prompt, as its first conversation got it, then the note. */
export function inPlaceBrief(
  description: string | null,
  fromConversationId: string,
  handoff: string,
): string {
  const note = `## Handoff from the previous conversation\n\nThe previous conversation on this task (${fromConversationId}) ended and handed its work to you: the task's tree, its decisions and its workers are yours as they were. Its note to you:\n\n${handoff.trim()}`;
  const task = description?.trim() ?? "";
  return task === "" ? note : `${task}\n\n${note}`;
}
