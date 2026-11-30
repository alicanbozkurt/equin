import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Website } from "@plugins/apps/plugins/website/plugins/shell/web";
import { FooterSubscribeField } from "./components/footer-subscribe-field";

export { SubscribeField } from "./components/subscribe-field";
export type { SubscribeFieldSource } from "./components/subscribe-field";

export default {
  description:
    "The website's product-updates signup: <SubscribeField source /> — one rounded address field and a quiet Subscribe (enabled only for a valid address, pending while it sends; honeypot and time-on-field as the contact form), turning into 'Thanks for subscribing, <address>!' with Use another address, a rate limit or a failure said inline. Contributes it to the footer of every page (Website.FooterLead); the homepage's Try it renders it under its buttons.",
  contributions: [
    Website.FooterLead({
      id: "subscribe",
      label: "Product updates",
      component: FooterSubscribeField,
    }),
  ],
} satisfies PluginDefinition;
