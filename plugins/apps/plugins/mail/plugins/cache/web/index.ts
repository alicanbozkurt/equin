import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ConfigV2 } from "@plugins/config_v2/web";
import { EmailFlow } from "@plugins/apps/plugins/mail/plugins/health/web";
import { DynamicEnum } from "@plugins/fields/plugins/dynamic-enum/plugins/config/web";
import { mailAccountConfig, mailCacheConfig } from "../core";
import { useMailProviderOptions } from "./internal/use-provider-options";

export { MailProviderChoice } from "./components/provider-choice";
// The Mail app step of the Email row, drawn from parts: what its exhibits render.
export { MailAppCalloutView } from "./components/mail-app-callout";
export { mailAppHop } from "./internal/mail-app-hop";
export { mailHealthOf } from "./internal/status-view";
import { useMailAppHop } from "./internal/use-mail-health";
import { MailAppCallout } from "./components/mail-app-callout";

export default {
  description:
    "The Mail cache, browser half: the Mail app's step of the health report's Email row (absent until Mail has been opened with an account; its callout reconnects a lost account) — attention while the account needs reconnecting, the last sync step failed or push is set up but down, grey while offline (cached mail still shown), ok once synced, saying how changes arrive (instant updates by push, or the fallback tick and why).; registers the cache's budgets (message body budget, conversations kept in the list cache, bodies prefetched per run) and the Mail account's provider (automatic: the connected one; or a registered provider by name, offered from their connect surfaces) for Settings → Config; MailProviderChoice — the same choice drawn in place of a mail list or thread refused provider-not-chosen (several accounts connected).",
  contributions: [
    ConfigV2.WebRegister({ descriptor: mailCacheConfig }),
    ConfigV2.WebRegister({ descriptor: mailAccountConfig }),
    DynamicEnum.Options({
      field: mailAccountConfig.fields.provider,
      useOptions: useMailProviderOptions,
    }),
    EmailFlow.Hop({
      hop: "mailapp",
      name: "Mail app",
      useHop: useMailAppHop,
      Callout: MailAppCallout,
    }),
  ],
} satisfies PluginDefinition;
