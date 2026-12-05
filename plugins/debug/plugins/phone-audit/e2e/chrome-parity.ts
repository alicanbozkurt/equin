// The phone audit's parity pass: every chrome action a laptop shows must be
// reachable on a phone — in the ⋯ menu or one of the sheets it opens.
//
// Chrome actions are declared in chrome regions (`defineChromeRegion`,
// primitives/action-presentation), which stamp each action's box with
// CHROME_ACTION_ATTR on both frames. Two findings:
//
// - an action a laptop shows whose stamp no phone menu or sheet shows (its
//   phone home dropped it), unless it says the ⋯ has it already
//   (`own-action`);
// - a control inside a desktop chrome host (CHROME_HOST_ATTR: a line of the
//   launcher popover) that is no region action's: hand-written chrome a phone
//   cannot draw.
//
// Compensates for: a chrome host may hand-write an action outside its
// region, which no type can refuse (task-1796473573-9aza1z).

import type { Page } from "playwright";
import {
  CHROME_ACTION_ATTR,
  CHROME_HOST_ATTR,
  CHROME_PART_ATTR,
  CHROME_PHONE_ATTR,
} from "@plugins/primitives/plugins/action-presentation/plugins/chrome-region/core";
import type { Finding } from "./audit-page";

interface Attrs {
  action: string;
  phone: string;
  host: string;
  part: string;
}

const ATTRS: Attrs = {
  action: CHROME_ACTION_ATTR,
  phone: CHROME_PHONE_ATTR,
  host: CHROME_HOST_ATTR,
  part: CHROME_PART_ATTR,
};

/** A chrome action on screen: its stamp, its phone placement, its name. */
interface ShownAction {
  key: string;
  phone: string;
  label: string;
}

interface Shown {
  actions: ShownAction[];
  /** Controls in a chrome host that are no region action's. */
  handWritten: { label: string; path: string }[];
}

/** Runs in the page: the chrome actions and hand-written host controls on screen. */
function shownChrome(attrs: Attrs): Shown {
  const CONTROL = "button, a[href], [role=button], input, select";
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    for (let e: Element | null = el; e; e = e.parentElement) {
      const cs = getComputedStyle(e);
      if (cs.visibility === "hidden" || Number(cs.opacity) < 0.05) return false;
      if (e.closest("[inert]")) return false;
    }
    return true;
  };
  const name = (el: Element): string =>
    (
      el.getAttribute("aria-label") ??
      el.textContent?.trim() ??
      el.tagName.toLowerCase()
    ).slice(0, 60);
  const actions: ShownAction[] = [];
  for (const box of document.querySelectorAll(`[${attrs.action}]`)) {
    const control = [...box.querySelectorAll(CONTROL)].find(visible);
    if (!control) continue;
    actions.push({
      key: box.getAttribute(attrs.action) ?? "",
      phone: box.getAttribute(attrs.phone) ?? "row",
      label: name(control),
    });
  }
  const handWritten: Shown["handWritten"] = [];
  for (const host of document.querySelectorAll(`[${attrs.host}]`)) {
    for (const control of host.querySelectorAll(CONTROL)) {
      if (!visible(control)) continue;
      if (control.closest(`[${attrs.action}], [${attrs.part}]`)) continue;
      handWritten.push({
        label: name(control),
        path: `[${attrs.host}] ${control.tagName.toLowerCase()}`,
      });
    }
  }
  return { actions, handWritten };
}

async function collect(page: Page, into: Map<string, ShownAction>) {
  const shown = await page.evaluate(shownChrome, ATTRS);
  for (const a of shown.actions) into.set(a.key, a);
  return shown.handWritten;
}

/**
 * The laptop's chrome actions: as the page loads, and with the launcher's
 * popover open (hovering the launcher).
 */
export async function desktopChrome(page: Page): Promise<{
  actions: Map<string, ShownAction>;
  handWritten: Shown["handWritten"];
}> {
  const actions = new Map<string, ShownAction>();
  const handWritten = await collect(page, actions);
  const launcher = page.locator('button[aria-label="All apps"]').first();
  if ((await launcher.count()) > 0 && (await launcher.isVisible())) {
    await launcher.hover();
    await page.waitForTimeout(700);
    handWritten.push(...(await collect(page, actions)));
    await page.mouse.move(0, page.viewportSize()?.height ?? 800);
    await page.waitForTimeout(300);
  }
  return { actions, handWritten };
}

/**
 * The phone's chrome actions: the ⋯ menu open, then each sheet a bubble
 * opens.
 */
export async function phoneChrome(
  page: Page,
): Promise<Map<string, ShownAction>> {
  const actions = new Map<string, ShownAction>();
  const fab = page.locator("[data-phone-action-button]");
  if ((await fab.count()) === 0) return actions;
  // Whether the menu is open: a `held` button (an app asking for a long
  // press) does not open on a tap, and a sheet Escape did not close keeps
  // the button away — its menu is not reachable that way, so stop there.
  const openMenu = async (): Promise<boolean> => {
    if ((await fab.getAttribute("aria-expanded")) !== "true") {
      await fab.click();
      await page.waitForTimeout(500);
    }
    return (await fab.getAttribute("aria-expanded")) === "true";
  };
  if (!(await openMenu())) return actions;
  await collect(page, actions);
  const bubbles = page.locator("[data-phone-bubble]");
  const count = await bubbles.count();
  for (let i = 0; i < count; i++) {
    if (!(await openMenu())) break;
    await bubbles.nth(i).click();
    await page.waitForTimeout(700);
    await collect(page, actions);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(500);
  }
  return actions;
}

/** The findings: what the laptop offers and the phone does not. */
export function parityFindings(
  desktop: {
    actions: Map<string, ShownAction>;
    handWritten: Shown["handWritten"];
  },
  phone: Map<string, ShownAction>,
): Finding[] {
  const none = { x: 0, y: 0, w: 0, h: 0 };
  const findings: Finding[] = [];
  for (const [key, action] of desktop.actions) {
    if (action.phone === "own-action" || phone.has(key)) continue;
    findings.push({
      kind: "chrome-parity",
      label: action.label,
      path: `[${CHROME_ACTION_ATTR}="${key}"]`,
      detail: `shown on a laptop, in no ⋯ menu or sheet on the phone (phone: ${action.phone})`,
      box: none,
    });
  }
  const seen = new Set<string>();
  for (const control of desktop.handWritten) {
    if (seen.has(control.label)) continue;
    seen.add(control.label);
    findings.push({
      kind: "chrome-parity",
      label: control.label,
      path: control.path,
      detail:
        "hand-written in desktop chrome, no chrome region's action: a phone cannot draw it (declare it with defineChromeRegion)",
      box: none,
    });
  }
  return findings;
}
