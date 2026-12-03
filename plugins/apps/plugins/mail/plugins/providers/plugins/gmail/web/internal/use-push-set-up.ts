import { useLive } from "@plugins/network/plugins/live/web";
import { gmailPushStatus } from "../../core";

/**
 * Whether instant updates are set up on this backend — when the Pub/Sub scope
 * is required. Not known yet reads as not set up: the requirement's notice is
 * an offer, never a verdict, and appears once the setup is read.
 */
export function usePushSetUp(): boolean {
  const read = useLive(gmailPushStatus);
  return read.status === "ready" && read.data.setup !== null;
}
