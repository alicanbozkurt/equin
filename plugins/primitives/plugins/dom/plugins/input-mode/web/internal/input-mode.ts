import { useLayoutEffect } from "react";
import { z } from "zod";
import {
  useBrowserValue,
  useMediaQuery,
} from "@plugins/primitives/plugins/dom/plugins/render-mode/web";
import { defineStore } from "@plugins/primitives/plugins/dom/plugins/web-storage/web";
import {
  forcedTouchMode,
  INSTALLED_WINDOW_QUERY,
  MOUSE_QUERY,
  PHONE_QUERY,
  PHONE_WINDOW_NAME,
  resolveTouch,
  TOUCH_MODE_ATTRIBUTE,
  TOUCH_QUERY,
  type TouchMode,
} from "../../core";

/**
 * The Touch mode the user picked (one entry; none = Auto). Per browser, not
 * per account: forcing touch on a laptop must not force it on the phone.
 * `local`, so the phone window (another window of the same browser) shares it.
 */
const touchModeStore = defineStore<Exclude<TouchMode, "auto">>({
  owner: "input-mode.touch",
  pageWide: { reason: "how the whole page is pointed at, not one app's state" },
  label: "Touch mode settings",
  area: "local",
  cap: "1 KB",
  ttl: Infinity,
  whenFull: "refuse",
  schema: z.enum(["phone", "on", "off"]),
});

const readTouchMode = (): TouchMode => {
  const read = touchModeStore.read();
  return read.kind === "value" ? read.value : "auto";
};
const subscribeTouchMode = (onChange: () => void): (() => void) =>
  touchModeStore.subscribe("", onChange);

/** The Touch mode the user picked: Auto, Phone-sized, or forced on / off. */
export function useTouchMode(): TouchMode {
  return useBrowserValue({
    name: "Touch mode",
    read: readTouchMode,
    subscribe: subscribeTouchMode,
    staticValue: "auto",
  });
}

/** Pick Touch mode, for every window of this browser (Phone-sized then
 *  turns touch on only in the windows that are a phone's width). */
export function setTouchMode(mode: TouchMode): void {
  if (mode === "auto") {
    touchModeStore.remove();
    return;
  }
  // A refused write is announced by web-storage (a toast and the health
  // row); the setting then stays as it was.
  touchModeStore.write("", mode);
}

const readIsPhoneWindow = (): boolean => window.name === PHONE_WINDOW_NAME;

/**
 * Whether this page is the phone window (`phone-window`'s pop-up). Fixed for
 * the window's life (`window.name`), so it is read once.
 */
export function useIsPhoneWindow(): boolean {
  return useBrowserValue({
    name: "window.name",
    read: readIsPhoneWindow,
    staticValue: false,
  });
}

/**
 * Whether the user is pointing with a finger: a coarse pointer that cannot
 * hover — or Touch mode forcing it in this window (On; Auto inside the phone
 * window; Phone-sized while the window is a phone's). For what the finger
 * changes: target sizes, hover-revealed controls, drag activation, keyboard
 * hints. Static render: false.
 */
export function useIsTouch(): boolean {
  const deviceTouch = useMediaQuery(TOUCH_QUERY, false);
  const mode = useTouchMode();
  const phoneWindow = useIsPhoneWindow();
  const phoneSized = useIsPhone();
  return resolveTouch({ mode, deviceTouch, phoneWindow, phoneSized });
}

/**
 * Whether a press made with `pointerType` counts as a finger's: a touch, or —
 * while Touch mode forces touch in this window — a mouse, so a laptop trying
 * the touch layout long-presses, holds-to-drag and swipes with the mouse as a
 * finger would. A pen keeps its own behaviour. Read at the press (not a
 * hook): for gesture code running in event listeners.
 */
export function isFingerPointer(pointerType: string): boolean {
  if (pointerType === "touch") return true;
  if (pointerType !== "mouse") return false;
  return (
    forcedTouchMode({
      mode: readTouchMode(),
      phoneWindow: readIsPhoneWindow(),
      phoneSized: window.matchMedia(PHONE_QUERY).matches,
    }) === "on"
  );
}

/**
 * Whether the WHOLE WINDOW is a phone's: under 768 px wide. For frame-level
 * choices only (the phone action button, one pane at a time, a drawer for the
 * sidebar); a component sizing itself reads its own box. Static render: false.
 */
export function useIsPhone(): boolean {
  return useMediaQuery(PHONE_QUERY, false);
}

/**
 * Whether the device is driven by a mouse or a trackpad ({@link MOUSE_QUERY}): a real
 * device signal, independent of the window's width and of Touch mode — a
 * laptop's phone window, or a tab narrowed to a phone's width with Touch mode
 * on, still has one; a real phone has none. For desktop tools kept on a
 * laptop testing the phone layout (the floating action bar beside the phone
 * action button). Static render: false.
 */
export function useHasMouse(): boolean {
  return useMediaQuery(MOUSE_QUERY, false);
}

/**
 * Whether the page runs as an installed app (its own window, no browser
 * chrome): there is then no browser Back button and no browser edge swipe, so
 * the page's own swipe Back is the only one. In a browser tab the browser's
 * edge swipe already goes back through history (a pane open is a history
 * entry), and Safari's cannot be cancelled. Static render: false.
 */
export function useIsInstalledWindow(): boolean {
  return useMediaQuery(INSTALLED_WINDOW_QUERY, false);
}

/**
 * Keeps {@link TOUCH_MODE_ATTRIBUTE} on `<html>` in step with what CSS cannot
 * know by itself — the user's Touch mode, the phone window (and, for
 * Phone-sized, the window's width) — so the `touch:`
 * variant agrees with {@link useIsTouch}. Mounted once, at `Core.Root`.
 */
export function TouchModeAttribute(): null {
  const mode = useTouchMode();
  const phoneWindow = useIsPhoneWindow();
  const phoneSized = useIsPhone();
  const forced = forcedTouchMode({ mode, phoneWindow, phoneSized });
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (forced === undefined) root.removeAttribute(TOUCH_MODE_ATTRIBUTE);
    else root.setAttribute(TOUCH_MODE_ATTRIBUTE, forced);
    return () => root.removeAttribute(TOUCH_MODE_ATTRIBUTE);
  }, [forced]);
  return null;
}
