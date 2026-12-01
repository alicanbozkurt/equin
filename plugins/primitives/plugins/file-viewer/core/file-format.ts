import {
  declaredContentType,
  type FileSource,
} from "@plugins/infra/plugins/paths/plugins/file-systems/core";
import { fileExtension } from "./file-git";

/**
 * A file format as a renderer recognises it: the extensions its files are
 * named with and the content types they are declared as. Both, because either
 * can be all a file says — a disk file has only its name, a mail part may have
 * only its type (an Outlook or Google invite is a `text/calendar` part with no
 * `.ics` name).
 */
export interface FileFormat {
  extensions: ReadonlySet<string>;
  /** Lower-case, parameter-free types (`text/calendar`). */
  contentTypes: ReadonlySet<string>;
}

/** Whether `file` is of `format`: by its extension, or by the type its owner declared. */
export function isFileOfFormat(file: FileSource, format: FileFormat): boolean {
  if (format.extensions.has(fileExtension(file.path))) return true;
  const declared = declaredContentType(file);
  return declared !== undefined && format.contentTypes.has(declared);
}
