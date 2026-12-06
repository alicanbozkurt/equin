import { z } from "zod";
import { defineLaunchOption } from "@plugins/tasks/plugins/launch-options/core";

/**
 * The app hosting the run as a side chat — its plugin id — or `null` for an
 * ordinary agent. Set by the host itself (`useStartThread`), never picked by
 * the user: it has no control, so it is sent as a host-set launch option
 * (`launchOptionSetting`), not through the composer's registry.
 */
export const threadHostLaunchOption = defineLaunchOption<string | null>({
  id: "thread-host",
  schema: z.string().min(1).nullable(),
  defaultValue: null,
});
