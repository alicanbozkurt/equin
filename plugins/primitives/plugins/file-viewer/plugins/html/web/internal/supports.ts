import {
  type FileFormat,
  isFileOfFormat,
} from "@plugins/primitives/plugins/file-viewer/core";
import type { FileSource } from "@plugins/infra/plugins/paths/plugins/file-systems/core";

const HTML: FileFormat = {
  extensions: new Set(["html", "htm", "xhtml"]),
  contentTypes: new Set(["text/html", "application/xhtml+xml"]),
};

export function supportsHtml(file: FileSource): "native" | false {
  return isFileOfFormat(file, HTML) ? "native" : false;
}
