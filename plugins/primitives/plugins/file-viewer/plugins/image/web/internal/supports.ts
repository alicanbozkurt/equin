import {
  type FileFormat,
  fileExtension,
  isFileOfFormat,
} from "@plugins/primitives/plugins/file-viewer/core";
import type { FileSource } from "@plugins/infra/plugins/paths/plugins/file-systems/core";

const IMAGE: FileFormat = {
  extensions: new Set([
    "png",
    "jpg",
    "jpeg",
    "gif",
    "webp",
    "svg",
    "ico",
    "bmp",
    "avif",
  ]),
  contentTypes: new Set([
    "image/png",
    "image/jpeg",
    "image/jpg",
    "image/gif",
    "image/webp",
    "image/svg+xml",
    "image/x-icon",
    "image/vnd.microsoft.icon",
    "image/bmp",
    "image/avif",
  ]),
};

export function supportsImage(file: FileSource): "native" | false {
  return isFileOfFormat(file, IMAGE) ? "native" : false;
}

/** Whether a folder entry named `name` is an image (a listing has names only). */
export function isImageName(name: string): boolean {
  return IMAGE.extensions.has(fileExtension(name));
}
