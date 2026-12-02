import type { SectionRefresh } from "@plugins/conversations/plugins/system-prompt/plugins/composer/server";

/**
 * A change notice: `lead` says what changed (and that it is information
 * only), then — since the agent's system prompt is fixed for the life of its
 * process — every section the change touches, rendered again, and the ones
 * that no longer apply named. Its next spawn renders them anyway.
 */
export function noticeText(
  lead: string,
  sections: readonly SectionRefresh[],
): string {
  const current = sections.filter((s) => s.kind === "current");
  const withdrawn = sections.filter((s) => s.kind === "withdrawn");
  const lines = [
    lead,
    "",
    "The parts of your system prompt this changes are now out of date — each `<equin-context>` below replaces the one of the same id, until a newer version of it reaches you:",
    "",
  ];
  if (current.length === 0)
    lines.push(
      "(none apply now — no rules beyond what your equin tools' descriptions say)",
    );
  else lines.push(current.map((s) => s.text).join("\n\n"));
  if (withdrawn.length > 0)
    lines.push(
      "",
      "No longer apply — disregard these parts of your system prompt:",
      ...withdrawn.map((s) => `- ${s.label} (\`${s.id}\`)`),
    );
  lines.push(
    "",
    "If you have work in progress, carry on with exactly that work under these rules. Otherwise, acknowledge in one line and stop.",
  );
  return lines.join("\n");
}

/** The mandate change notice's lead: a mandate says what the agent may do,
 * never that it should do anything now. */
export const MANDATE_CHANGE_LEAD =
  "Your task's mandate was just changed by the user. This is for your information only — it is NOT a request to act: do not start, change or stop any work because of it, and do not use any newly granted capability unless the user explicitly asks you to. Your equin MCP tools were refreshed to match.";

/** The lead of the notice a settled edit of a prompt the agent's system
 * prompt is written from (Settings → Config) sends. */
export const PROMPT_EDIT_LEAD =
  "The user just edited instructions your system prompt is written from. This is for your information only — it is NOT a request to act: do not start, change or stop any work because of it. Follow the new version from here.";

/** The lead of the notice a spawn sends when the conversation still holds an
 * earlier notice of a section its new system prompt carries in another
 * version (that notice would otherwise keep replacing it). */
export const RESPAWN_LEAD =
  "Your process was just restarted with a current system prompt, and an earlier notice in this conversation still carries an older version of some of its parts. This is for your information only — it is NOT a request to act.";

/** The lead of the notice a compaction sends when the notices it folded away
 * had carried a newer version of a section than the system prompt has. */
export const COMPACTION_LEAD =
  "Your context was just compacted, and the notices that had updated parts of your system prompt were folded into the summary. This is for your information only — it is NOT a request to act.";

/** The lead of the notice a conversation gets when it takes over running its
 * task (the conversation it was opened beside closed): it now works under its
 * task's mandate, `label`, instead of the one it stated. */
export function runHandedOverLead(label: string): string {
  return `The conversation that ran your task has closed, so this conversation now runs it: it works under your task's mandate — ${label} — instead of the one it had as a conversation opened beside it. This is for your information only — it is NOT a request to act: do not start, change or stop any work because of it, and do not use any newly granted capability unless the user explicitly asks you to. Your equin MCP tools were refreshed to match.`;
}

/** What a conversation stating its own mandate (a side chat opened beside the
 * one running its task) is told when its TASK's mandate changes: nothing
 * changed for it — said, so it never reads the change as its own. */
export function sideChatMandateNote(
  taskMandate: string,
  ownMandate: string,
): string {
  return `Your task's mandate was just changed by the user, to ${taskMandate}. This conversation was opened beside the one that runs your task, so it keeps working as ${ownMandate}: nothing changed for you — your tools and rules are as they were. It works under your task's mandate only once that conversation closes. This is for your information only — it is NOT a request to act.`;
}

/** Which live conversations on the moved tasks a mandate change reaches, and
 * how: the one running its task (no stated mandate) follows the task's —
 * its tools and sections are sent again; one stating its own does not, and
 * is only told so. */
export function routeMandateChange<
  C extends { taskId: string; mandateRef: string | null },
>(
  live: readonly C[],
  taskIds: ReadonlySet<string>,
): { follows: C[]; side: C[] } {
  const moved = live.filter((c) => taskIds.has(c.taskId));
  return {
    follows: moved.filter((c) => c.mandateRef === null),
    side: moved.filter((c) => c.mandateRef !== null),
  };
}
