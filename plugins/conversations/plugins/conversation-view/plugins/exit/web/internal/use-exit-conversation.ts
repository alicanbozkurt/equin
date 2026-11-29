import { useMemo } from "react";
import {
  useFetchEndpoint,
  useMachineAvailability,
} from "@plugins/infra/plugins/endpoints/web";
import {
  conversationCloser,
  type ConversationCloser,
} from "@plugins/tasks/plugins/tasks-core/web";
import { exitConversation } from "../../shared";

/**
 * Close (no task state changes), shown closed at click on every read
 * (tasks-core's `writeConversationClose`). The only way the browser sends
 * `exitConversation`: the endpoint is this plugin's own (`shared/`).
 */
export function useExitConversation(): ConversationCloser<void> {
  const fetchEndpoint = useFetchEndpoint();
  const availability = useMachineAvailability(exitConversation);
  return useMemo(
    () =>
      conversationCloser(availability, (id) =>
        fetchEndpoint(exitConversation, { id }),
      ),
    [availability, fetchEndpoint],
  );
}
