import { useLayoutEffect, useState } from "react";
import { z } from "zod";
import { useBrowserValue } from "@plugins/primitives/plugins/dom/plugins/render-mode/web";
import { defineStore } from "@plugins/primitives/plugins/dom/plugins/web-storage/web";
import { PHONE_QUERY } from "@plugins/primitives/plugins/dom/plugins/input-mode/core";
import {
  KEYBOARD_INSET_VAR,
  keyboardInsetOf,
  keyboardInsetRule,
  SIMULATED_KEYBOARD_HEIGHT,
} from "../../core";

/**
 * The simulated keyboard's height, when the user (or a test) turned it on.
 * Headless Chromium and a laptop have no on-screen keyboard, so this stands in
 * for one: while an editable element has focus, the inset is this tall, as a
 * phone's keyboard would be. Per browser, like Touch mode, so the phone window
 * shares it. No entry: off.
 */
const simulationStore = defineStore<number>({
  owner: "viewport-insets.keyboard-simulation",
  pageWide: {
    reason: "stands in for the device's keyboard, which covers the whole page",
  },
  label: "Simulated on-screen keyboard",
  area: "local",
  cap: "1 KB",
  ttl: Infinity,
  whenFull: "refuse",
  schema: z.number().int().positive(),
});

function readSimulation(): number | null {
  const read = simulationStore.read();
  return read.kind === "value" ? read.value : null;
}

/** Whether the simulated keyboard is on (its height), or `null`. */
export function useKeyboardSimulation(): number | null {
  return useBrowserValue({
    name: "Simulated keyboard",
    read: readSimulation,
    subscribe: (onChange) => simulationStore.subscribe("", onChange),
    staticValue: null,
  });
}

/** Turn the simulated keyboard on (a phone's height) or off. */
export function setKeyboardSimulation(on: boolean): void {
  if (on) simulationStore.write("", SIMULATED_KEYBOARD_HEIGHT);
  else simulationStore.remove();
}

const TEXT_INPUT_TYPES = new Set([
  "text",
  "search",
  "email",
  "url",
  "tel",
  "password",
  "number",
]);

/** Whether focusing `el` brings up a phone's on-screen keyboard. */
function opensKeyboard(el: Element | null): boolean {
  if (el instanceof HTMLTextAreaElement) return !el.readOnly && !el.disabled;
  if (el instanceof HTMLInputElement)
    return TEXT_INPUT_TYPES.has(el.type) && !el.readOnly && !el.disabled;
  return el instanceof HTMLElement && el.isContentEditable;
}

/**
 * The one measurement: the real keyboard (from `visualViewport`) or, while
 * the simulation is on and an editable has focus, the simulated one.
 */
function measure(): number {
  const vv = window.visualViewport;
  const real = vv
    ? keyboardInsetOf({
        layoutHeight: document.documentElement.clientHeight,
        visualHeight: vv.height,
        offsetTop: vv.offsetTop,
        scale: vv.scale,
      })
    : 0;
  // Only in a phone-sized window (the phone window, a narrowed one): the
  // setting is per browser, and a laptop's own windows have no keyboard to
  // stand in for.
  const simulated = readSimulation();
  const fake =
    simulated !== null &&
    window.matchMedia(PHONE_QUERY).matches &&
    opensKeyboard(document.activeElement)
      ? simulated
      : 0;
  return Math.max(real, fake);
}

// One subscription for the page, opened by its first reader and closed by
// its last: the visual viewport's resize / scroll, focus moving (for the
// simulation, which follows focus as a real keyboard does) and the simulation
// setting itself.
let current = 0;
const readers = new Set<() => void>();
let close: (() => void) | null = null;

function update(): void {
  const next = measure();
  if (next === current) return;
  current = next;
  for (const reader of readers) reader();
}

function open(): () => void {
  const vv = window.visualViewport;
  // Focus has moved by the time the microtask runs (during `focusout`,
  // `activeElement` may still be the element leaving).
  const onFocus = () => queueMicrotask(update);
  vv?.addEventListener("resize", update);
  vv?.addEventListener("scroll", update);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("focusout", onFocus);
  const unsubscribe = simulationStore.subscribe("", update);
  update();
  return () => {
    vv?.removeEventListener("resize", update);
    vv?.removeEventListener("scroll", update);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("focusout", onFocus);
    unsubscribe();
  };
}

function subscribe(onChange: () => void): () => void {
  readers.add(onChange);
  close ??= open();
  return () => {
    readers.delete(onChange);
    if (readers.size > 0) return;
    close?.();
    close = null;
    current = 0;
  };
}

const read = (): number => current;

/**
 * How much of the frame the on-screen keyboard takes, in CSS px: 0 while it
 * is down — and 0 where the browser already shrank the layout viewport for it
 * (Chrome Android, `resizes-content`), since there is nothing left to take.
 * So it says "the frame must make room", not "a keyboard is up". For the rare
 * reader that must compute with it; layout reads the CSS variables instead
 * (`--keyboard-inset`, `--inset-bottom`, `--dock-bottom`, or `KeyboardDock`).
 * Static render: 0.
 */
export function useKeyboardInset(): number {
  return useBrowserValue({
    name: "Keyboard inset",
    read,
    subscribe,
    staticValue: 0,
  });
}

/**
 * Publishes the keyboard's height as {@link KEYBOARD_INSET_VAR} on its readers
 * (`#root` and every element wearing `VIEWPORT_INSETS_CLASS`) through a
 * stylesheet of its own, adopted while mounted — never on `<html>`, whose
 * inherited custom property would restyle the whole page on each change. So
 * the frame (`#root`, in app.css) ends at the keyboard's top edge. Mounted
 * once, at `Core.Root`.
 */
export function KeyboardInsetVar(): null {
  const inset = useKeyboardInset();
  const [sheet] = useState(() => new CSSStyleSheet());
  useLayoutEffect(() => {
    document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
    return () => {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter(
        (s) => s !== sheet,
      );
    };
  }, [sheet]);
  useLayoutEffect(() => {
    // 0 is app.css's own default: the sheet then holds nothing.
    sheet.replaceSync(inset === 0 ? "" : keyboardInsetRule(inset));
  }, [inset, sheet]);
  return null;
}
