import { useConfigResult } from "@plugins/config_v2/web";
import {
  mapResource,
  type ResourceResult,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { gmailConfig } from "../../shared/config";

/** Whether Gmail access is switched on, as a read: not known until the config is. */
export function useGmailEnabled(): ResourceResult<boolean> {
  return mapResource(useConfigResult(gmailConfig), (c) => c.enabled);
}
