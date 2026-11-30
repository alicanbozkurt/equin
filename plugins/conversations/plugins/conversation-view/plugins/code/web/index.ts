import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { useEditedFile, useEditedFiles } from "./use-edited-files";
export {
  gitStatusBadge,
  type GitStatusBadgePaint,
} from "./internal/git-status-colors";

export default {
  description:
    "Meta plugin hosting code-related contributions for a conversation (edited files, viewer, etc.).",
} satisfies PluginDefinition;
