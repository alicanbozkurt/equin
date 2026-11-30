import { useState } from "react";
import {
  locationKey,
  type FileSource,
} from "@plugins/infra/plugins/paths/plugins/file-systems/core";

/**
 * The same `FileSource` object for as long as it names the same file
 * (`locationKey`). Hosts build the location inline (`{ fs: "checkout",
 * checkout, path }`), a fresh object every render, so anything keyed on it
 * would re-resolve each render.
 */
export function useStableLocation(file: FileSource): FileSource {
  const key = locationKey(file);
  const [held, setHeld] = useState({ key, file });
  if (held.key !== key) {
    // A different file: adopt it during render (React's derived-state form).
    setHeld({ key, file });
    return file;
  }
  return held.file;
}
