import {
  type FileFormat,
  isFileOfFormat,
} from "@plugins/primitives/plugins/file-viewer/core";
import type { FileSource } from "@plugins/infra/plugins/paths/plugins/file-systems/core";

const MARKDOWN: FileFormat = {
  extensions: new Set(["md", "mdx", "markdown"]),
  contentTypes: new Set(["text/markdown", "text/x-markdown"]),
};

export function supportsMarkdown(file: FileSource): "native" | false {
  return isFileOfFormat(file, MARKDOWN) ? "native" : false;
}
