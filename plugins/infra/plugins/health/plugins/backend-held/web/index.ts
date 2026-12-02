import {
  Core,
  type PluginDefinition,
} from "@plugins/framework/plugins/web-sdk/core";
import { BackendHeldNotice } from "./components/backend-held-notice";
import { BackendHeldLayer } from "./internal/layer";

export default {
  description:
    "The notice over an open tab whose backend is held (a Postgres major upgrade, a data reset): while the page's live socket is down it keeps one long-wait hold watch open on the gateway (the app's own host, so a deployed site's visitors too), which answers the moment the hold begins or ends — the hold's reason over the app, gone by itself once the hold ends. What a fresh page load gets as the gateway's held page, for a tab that was already open.",
  contributions: [
    Core.Root({ component: BackendHeldNotice, scope: "page" }),
    BackendHeldLayer.contribution,
  ],
} satisfies PluginDefinition;
