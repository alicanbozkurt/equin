import { useMemo } from "react";
import {
  useFetchEndpoint,
  useMachineAvailability,
} from "@plugins/infra/plugins/endpoints/web";
import {
  conversationCloser,
  type ConversationCloser,
} from "@plugins/tasks/plugins/tasks-core/web";
import { dropAndExit } from "../../shared";

/**
 * Drop & Close, the conversation shown closed at click on every read
 * (tasks-core's `writeConversationClose`); the answer says whether the task
 * was dropped (the server's decision — its "Dropped" notice is the caller's,
 * once it answers). The only way the browser sends `dropAndExit`: the
 * endpoint is this plugin's own (`shared/`).
 */
export function useDropAndExit(): ConversationCloser<{ dropped: boolean }> {
  const fetchEndpoint = useFetchEndpoint();
  const availability = useMachineAvailability(dropAndExit);
  return useMemo(
    () =>
      conversationCloser(availability, (id) =>
        fetchEndpoint(dropAndExit, { id }),
      ),
    [availability, fetchEndpoint],
  );
}
