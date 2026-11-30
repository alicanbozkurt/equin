import { useCallback } from "react";
import { useFetchEndpoint } from "@plugins/infra/plugins/endpoints/web";
import {
  subscribeEndpoint,
  type SubscribeBody,
  type SubscribeResponse,
} from "../../core";

/**
 * A signup field's send: posts one address over the subtree's transport and
 * answers `subscribed` or `rate-limited`. No answer, or a refusal, throws
 * (`TypeError` / `EndpointError`) — the field says so inline.
 *
 * A site takes signups by importing THIS (web) barrel: a composition's closure
 * follows same-runtime imports, so a site that imported only `core` would ship
 * the field without the server half that stores its subscribers.
 */
export function useSubscribe(): (
  body: SubscribeBody,
) => Promise<SubscribeResponse> {
  const fetchEndpoint = useFetchEndpoint();
  return useCallback(
    (body: SubscribeBody) => fetchEndpoint(subscribeEndpoint, {}, { body }),
    [fetchEndpoint],
  );
}
