/**
 * Sizing a tab's window so its page is a given layout — the recorder's
 * presets and Mobile view's phone both size through it.
 */
import {
  sizeRefusalText,
  windowBoundsFor,
  type WindowBounds,
} from "../core/viewport";
import { chrome, type ChromeWindow } from "./chrome-api";
import { measureTab } from "./measure";

/**
 * Size the window so the tab's page is `page` (un-maximized first): resize,
 * wait for the page to
 * take it, and correct once by what is left (the chrome can change as the
 * window shrinks — a bookmarks bar wrapping). Still off: fail loudly.
 */
export async function sizeWindow(
  tabId: number,
  win: { id: number; state?: ChromeWindow["state"] },
  page: { width: number; height: number },
): Promise<void> {
  const windowId = win.id;
  // A maximized (or full-screen) window takes no bounds: make it normal first.
  if (win.state !== "normal")
    await chrome.windows.update(windowId, { state: "normal" });
  let measure = await measureTab(tabId);
  for (let attempt = 0; attempt < 2; attempt++) {
    const bounds = windowBoundsFor(page, measure);
    if (!bounds.ok) throw new Error(sizeRefusalText(bounds.reason));
    await resizeTo(windowId, bounds.value);
    measure = await measureTab(tabId, page);
    if (
      measure.innerWidth === page.width &&
      measure.innerHeight === page.height
    )
      return;
  }
  throw new Error(
    `The window would not size the page to ${page.width} × ${page.height} (it is ${measure.innerWidth} × ${measure.innerHeight}).`,
  );
}

async function resizeTo(windowId: number, b: WindowBounds): Promise<void> {
  await chrome.windows.update(windowId, {
    left: Math.round(b.left),
    top: Math.round(b.top),
    width: Math.round(b.width),
    height: Math.round(b.height),
  });
}
