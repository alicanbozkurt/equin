import { useMemo } from "react";
import {
  useFetchEndpoint,
  useMachineAvailability,
} from "@plugins/infra/plugins/endpoints/web";
import {
  conversationCloser,
  type ConversationCloser,
} from "@plugins/tasks/plugins/tasks-core/web";
import { holdAndExit } from "../../shared";

/**
 * Hold & Close, the conversation shown closed at click on every read
 * (tasks-core's `writeConversationClose`); the task's hold arrives by push.
 */
export function useHoldAndExit(): ConversationCloser<void> {
  const fetchEndpoint = useFetchEndpoint();
  const availability = useMachineAvailability(holdAndExit);
  return useMemo(
    () =>
      conversationCloser(availability, (id) =>
        fetchEndpoint(holdAndExit, { id }),
      ),
    [availability, fetchEndpoint],
  );
}
