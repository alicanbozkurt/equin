import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { BrowserExtension } from "@plugins/companions/plugins/browser-extension/web";
import { MobileViewSection } from "./components/mobile-view-section";

export default {
  description:
    "The browser extension's Mobile view switch (BrowserExtension.Section 'mobile-view'), shown on an equin page: on moves the tab into a phone-sized window of its own (the Phone device size, no reload) and draws it as a phone's (input-mode's Mobile view: the phone layout, touch under Touch mode Auto); off — here, or the page's own view-options switch — sets the page back and moves the tab back where it was.",
  contributions: [
    BrowserExtension.Section({
      id: "mobile-view",
      label: "Mobile view",
      component: MobileViewSection,
    }),
  ],
} satisfies PluginDefinition;
