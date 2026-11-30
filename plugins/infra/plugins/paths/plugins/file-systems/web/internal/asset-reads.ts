import type { AssetBytes } from "@plugins/infra/plugins/endpoints/web";
import { FILE_BYTES_MAX, FILE_TEXT_MAX_BYTES } from "../../core";
import type { FileBytesState } from "./use-file-bytes";
import type { FileTextState } from "./use-file-text";

/** How far a text read looks for a NUL before calling the file binary (as the servers' reads do). */
const BINARY_SNIFF_BYTES = 8 * 1024;

/**
 * An endpoint-served file's bytes as the state every bytes reader shows: an
 * answer about the file (404 → `missing`, 403 → `denied`, over the cap →
 * `too-large`) is `unavailable`; any other failure is an `error` in the
 * route's own words.
 */
export function assetBytesState(read: AssetBytes): FileBytesState {
  switch (read.kind) {
    case "loading":
      return { kind: "loading" };
    case "unavailable":
      return {
        kind: "unavailable",
        reason: "unavailable",
        message: read.message,
      };
    case "error":
      if (read.status === 404)
        return { kind: "unavailable", reason: "missing" };
      if (read.status === 403) return { kind: "unavailable", reason: "denied" };
      return { kind: "error", message: read.message };
    case "ready":
      return read.bytes.byteLength > FILE_BYTES_MAX
        ? { kind: "unavailable", reason: "too-large" }
        : { kind: "ok", bytes: read.bytes };
  }
}

/**
 * An endpoint-served file's bytes as text, under the rules every file
 * system's `text` read keeps: capped at {@link FILE_TEXT_MAX_BYTES}, `binary`
 * when a NUL is in the first 8 KB, UTF-8 otherwise.
 */
export function assetTextState(read: AssetBytes): FileTextState {
  const bytes = assetBytesState(read);
  switch (bytes.kind) {
    case "loading":
    case "error":
      return bytes;
    case "unavailable":
      switch (bytes.reason) {
        case "unsupported":
          return {
            kind: "error",
            message: "This file cannot be read from its source.",
          };
        case "unavailable":
          return bytes;
        case "too-large":
        case "missing":
        case "denied":
          return { kind: "unavailable", reason: bytes.reason };
      }
    case "ok": {
      if (bytes.bytes.byteLength > FILE_TEXT_MAX_BYTES) {
        return { kind: "unavailable", reason: "too-large" };
      }
      const view = new Uint8Array(bytes.bytes);
      if (view.subarray(0, BINARY_SNIFF_BYTES).includes(0)) {
        return { kind: "unavailable", reason: "binary" };
      }
      return { kind: "ok", content: new TextDecoder().decode(view) };
    }
  }
}
