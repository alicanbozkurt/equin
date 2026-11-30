import { useEffect } from "react";
import { installLongPressMenu } from "./long-press-menu";

/** Mounted once via `Core.Root`: a touch long-press is a `contextmenu`. */
export function LongPressMenuRoot() {
  useEffect(() => installLongPressMenu(), []);
  return null;
}
