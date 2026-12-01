import {
  type FileFormat,
  isFileOfFormat,
} from "@plugins/primitives/plugins/file-viewer/core";
import type { FileSource } from "@plugins/infra/plugins/paths/plugins/file-systems/core";

export type MediaKind = "video" | "audio";

// Containers a browser media element may play. Whether it actually can
// depends on the codec inside (an HEVC .mov, most .mkv/.avi in Chrome), which
// only the element can tell — a file it cannot decode falls back to "No
// preview". MIDI is not audio here: Sonata's file preview renders it.
const FORMATS: Record<MediaKind, FileFormat> = {
  video: {
    extensions: new Set(["mp4", "m4v", "mov", "webm", "ogv", "mkv", "avi"]),
    contentTypes: new Set([
      "video/mp4",
      "video/x-m4v",
      "video/quicktime",
      "video/webm",
      "video/ogg",
      "video/x-matroska",
      "video/x-msvideo",
    ]),
  },
  audio: {
    extensions: new Set([
      "mp3",
      "wav",
      "flac",
      "ogg",
      "oga",
      "opus",
      "m4a",
      "aac",
    ]),
    contentTypes: new Set([
      "audio/mpeg",
      "audio/mp3",
      "audio/wav",
      "audio/x-wav",
      "audio/wave",
      "audio/vnd.wave",
      "audio/flac",
      "audio/x-flac",
      "audio/ogg",
      "audio/opus",
      "audio/mp4",
      "audio/x-m4a",
      "audio/aac",
    ]),
  },
};

/** By extension or declared type, in any file system: every one serves the bytes (`fileUrl`). */
export function supportsMedia(
  kind: MediaKind,
  file: FileSource,
): "native" | false {
  return isFileOfFormat(file, FORMATS[kind]) ? "native" : false;
}
