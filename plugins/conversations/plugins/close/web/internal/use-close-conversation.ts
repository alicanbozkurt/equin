import { useCallback } from "react";
import { useFetchEndpoint } from "@plugins/infra/plugins/endpoints/web";
import { writeConversationClose } from "@plugins/tasks/plugins/tasks-core/web";
import { closeConversation } from "../../shared";

/**
 * Close a conversation on any host (the agent stop is the desktop's own
 * teardown), shown closed at click on every read (tasks-core's
 * `writeConversationClose`). Rejects when the server refused it — the
 * conversation is then back as it was, and the caller says so.
 */
export function useCloseConversation(): (id: string) => Promise<void> {
  const fetchEndpoint = useFetchEndpoint();
  return useCallback(
    (id: string) =>
      writeConversationClose(id, () =>
        fetchEndpoint(closeConversation, { id }),
      ),
    [fetchEndpoint],
  );
}
