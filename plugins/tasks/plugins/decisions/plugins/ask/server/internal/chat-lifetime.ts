import { defineDbTriggers } from "@plugins/database/plugins/db-triggers/server";
import { DECISION_ASK_SUBJECT_KIND } from "../../core";

// ── A decision's side chat lives as long as its decision ────────────────
//
// A side chat's task is filed ABOUT its decision (`tasks_ext_subject`, kind
// `decision-ask`, id the decision's id) — a link with no foreign key, since
// task-subject names no subject's table. A decision goes only with its asking
// task (`decisions.task_id` cascades) and no app path deletes a task: a
// decision disappears only when a task row is deleted outright (an e2e
// cleanup, a hand-run DELETE). Every such deletion left the chat's task
// `in_progress` and its agent running, with nothing left to answer.
//
// So the database ties the two, in the deleting statement, whatever path
// deleted the decision: the chat's tasks are deleted with it — their attempts
// and conversations by the tasks cascade. The agent of a conversation whose
// row is gone is stopped by the status sweep (`stopAgentsOfClosed` in
// conversations' status reconciler: an agent no row claims any more). A
// listener on a "task deleted" event would be skipped by exactly the paths
// that delete: none of them emits anything.
const DELETE_CHAT_FN = `CREATE OR REPLACE FUNCTION decision_ask_delete_chat()
  RETURNS trigger
  LANGUAGE plpgsql
  AS $$
BEGIN
  DELETE FROM tasks t
   USING tasks_ext_subject s
   WHERE s.parent_id = t.id
     AND s.subject_kind = '${DECISION_ASK_SUBJECT_KIND}'
     AND s.subject_id = OLD.id;
  RETURN NULL;
END;
$$`;

export const decisionChatLifetime = defineDbTriggers({
  id: "tasks.decisions.ask.chat-lifetime",
  functions: [
    { name: "decision_ask_delete_chat", args: "", ddl: DELETE_CHAT_FN },
  ],
  triggers: [
    {
      name: "decision_ask_delete_chat",
      table: "decisions",
      ddl: `CREATE OR REPLACE TRIGGER decision_ask_delete_chat
  AFTER DELETE ON decisions
  FOR EACH ROW
  EXECUTE FUNCTION decision_ask_delete_chat()`,
    },
  ],
});
