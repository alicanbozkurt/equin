import {
  Core,
  type PluginDefinition,
} from "@plugins/framework/plugins/web-sdk/core";
import { Browser } from "@plugins/apps/plugins/browser/plugins/shell/web";
import { Viewport } from "./components/viewport";
import { OpenExternal } from "./components/open-external";
import { RemotePageCloser } from "./components/page-closer";

export { closeRemotePages } from "./components/page-closer";

export default {
  description:
    "Browser webview: the active tab's page streamed from the engine's Chromium — JPEG screencast frames drawn on a canvas, mouse / wheel / keyboard / IME / clipboard input sent back over the tab's engine socket, the page's dialogs, <select> menus, popups, downloads and file choosers (an upload prompt streaming the picked files to the page) rendered with app primitives, and a 'Show it here' state when another window took over the tab — with a loading bar, the start page for an empty tab, closed tabs' remote pages closed on the host (and, through closeRemotePages(keys) and a page-root closer, the pages of a surface that is gone — a closed web-page pane), plus an open-in-system-browser chrome action.",
  contributions: [
    Browser.Viewport({ id: "viewport", component: Viewport }),
    Browser.Actions({ id: "open-external", component: OpenExternal }),
    Core.Root({ component: RemotePageCloser, scope: "page" }),
  ],
} satisfies PluginDefinition;
