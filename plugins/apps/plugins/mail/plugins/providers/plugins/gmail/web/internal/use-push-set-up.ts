import { useLive } from "@plugins/network/plugins/live/web";
import {
  mapResource,
  type ResourceResult,
  type ResourceUnavailable,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { gmailPushStatus } from "../../core";

/**
 * Whether instant updates are set up on this backend — when the Pub/Sub scope
 * is required — as a read: not known until the setup is.
 */
export function usePushSetUp(): ResourceResult<boolean> | ResourceUnavailable {
  return mapResource(useLive(gmailPushStatus), (s) => s.setup !== null);
}
