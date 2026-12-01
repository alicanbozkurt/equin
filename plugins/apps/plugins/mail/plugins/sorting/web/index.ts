import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { ConfigV2 } from "@plugins/config_v2/web";
import { mailBundlesConfig, mailSortingConfig } from "../core";

export default {
  description:
    "Mail v2 sorting, browser half: registers the mail-sorting switch (off until the Inbox's bundles land) and the mail-bundles setting (labels as bundles, per label) for Settings → Config.",
  contributions: [
    ConfigV2.WebRegister({ descriptor: mailSortingConfig }),
    ConfigV2.WebRegister({ descriptor: mailBundlesConfig }),
  ],
} satisfies PluginDefinition;
