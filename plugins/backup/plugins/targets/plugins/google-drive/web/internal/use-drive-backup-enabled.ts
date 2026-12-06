import { useConfigResult } from "@plugins/config_v2/web";
import {
  mapResource,
  type ResourceResult,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { googleDriveBackupConfig } from "../../shared/config";

/** Whether the Google Drive backup target is on, as a read: not known until the config is. */
export function useDriveBackupEnabled(): ResourceResult<boolean> {
  return mapResource(
    useConfigResult(googleDriveBackupConfig),
    (c) => c.enabled,
  );
}
