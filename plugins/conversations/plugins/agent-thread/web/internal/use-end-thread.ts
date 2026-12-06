import { useMemo } from "react";
import {
  useFetchEndpoint,
  useMachineAvailability,
} from "@plugins/infra/plugins/endpoints/web";
import {
  conversationCloser,
  type ConversationCloser,
} from "@plugins/tasks/plugins/tasks-core/web";
import { endThread } from "../../shared";

/**
 * End a thread, the conversation shown closed at click on every read
 * (tasks-core's `writeConversationClose`); the task's settlement (`done`) is
 * the server's. The only way the browser sends `endThread`: the endpoint is
 * this plugin's own (`shared/`).
 */
export function useEndThread(): ConversationCloser<{ ok: true }> {
  const fetchEndpoint = useFetchEndpoint();
  const availability = useMachineAvailability(endThread);
  return useMemo(
    () =>
      conversationCloser(availability, (id) =>
        fetchEndpoint(endThread, { id }),
      ),
    [availability, fetchEndpoint],
  );
}
