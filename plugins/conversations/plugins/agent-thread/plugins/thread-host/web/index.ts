import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { FieldPresentation } from "@plugins/network/plugins/live/web";
import { threadHostShape } from "../core";

export default {
  description:
    'The exposed `sideChatOf` field ("Side chat of") of every list whose rows reach a task: the plugin hosting a side chat\'s thread, empty for an ordinary agent. The sidebar Queue opens filtered to `is empty`.',
  contributions: [
    FieldPresentation.Register({ owner: threadHostShape.exposure }),
  ],
} satisfies PluginDefinition;
