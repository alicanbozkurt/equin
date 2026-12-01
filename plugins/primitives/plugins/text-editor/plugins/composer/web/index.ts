import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";

export { ComposerField, ComposerRule } from "./components/composer-field";
export type { ComposerFieldProps } from "./components/composer-field";

export default {
  description:
    "Composer field: a TextEditor whose control bar lives INSIDE its own border, via the editor's bottomSlot. One box, one focus ring, one density.",
  contributions: [],
} satisfies PluginDefinition;
