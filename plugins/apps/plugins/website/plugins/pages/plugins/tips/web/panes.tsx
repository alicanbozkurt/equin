import { Pane, defineRoute } from "@plugins/primitives/plugins/pane/web";
import { websiteApp } from "@plugins/apps/plugins/website/plugins/shell/core";
import {
  WebsiteHeader,
  websitePagePart,
} from "@plugins/apps/plugins/website/plugins/shell/web";
import { tipsPage } from "../core";

/**
 * The tips page at `/about/tips` — the published tips of the day, read live
 * from the site's box, searched, sorted and shown as a list or a grid.
 * `;tip=<entry id>` is one tip's permalink: the list scrolls to it, the grid
 * opens it in its dialog.
 *
 * Wears the shared site header (`actions: WebsiteHeader`). The body is its own
 * chunk, fetched only where the page is shown.
 */
export const tipsPane = Pane.define({
  route: defineRoute({ id: "website-tips", segment: "tips;tip" }),
  app: websiteApp,
  actions: WebsiteHeader,
  title: tipsPage.title,
  component: websitePagePart(tipsPage, () =>
    import("./components/tips-body").then((m) => m.TipsBody),
  ),
});
