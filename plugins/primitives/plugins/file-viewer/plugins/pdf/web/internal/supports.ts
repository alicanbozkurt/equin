import {
  type FileFormat,
  isFileOfFormat,
} from "@plugins/primitives/plugins/file-viewer/core";
import type { FileSource } from "@plugins/infra/plugins/paths/plugins/file-systems/core";

const PDF: FileFormat = {
  extensions: new Set(["pdf"]),
  contentTypes: new Set(["application/pdf"]),
};

/** Every file system serves a PDF's bytes (`fileUrl`). */
export function supportsPdf(file: FileSource): "native" | false {
  return isFileOfFormat(file, PDF) ? "native" : false;
}
