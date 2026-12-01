import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ConfigV2 } from "@plugins/config_v2/server";
import { MailRowDerivers } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { mailBundlesConfig, mailSortingConfig } from "../core";
import { sortingDeriver } from "./internal/deriver";
import { watchSortingSettings } from "./internal/watch";

export { MailSorting } from "./internal/rules-slot";
export {
  _mailMessageSorts,
  _mailSenderMemo,
  _mailSenderRules,
} from "./internal/tables";

export default {
  description:
    "Mail v2 sorting, server half: the mail_message_sorts, mail_sender_memo and mail_sender_rules tables (user data, kept in backups and forks), the MailSorting.Rule slot for built-in sender rules (data), and the Mail cache's row deriver — stage 1 on every summary the cache reads (each received message outside Spam and Trash sorted once from the user's rule for its sender, the most specific built-in rule or a settled sender memo; otherwise left sorting for stage 2) and the Bundle / Needs you / Sorting columns of every thread row (a bundled Gmail label first, else the newest sorted message's bundle). All behind Settings → Config → mail-sorting (off), with the mail-bundles setting for which labels act as bundles.",
  contributions: [
    ConfigV2.Register({ descriptor: mailSortingConfig }),
    ConfigV2.Register({ descriptor: mailBundlesConfig }),
    MailRowDerivers.Deriver(sortingDeriver),
  ],
  onReady: watchSortingSettings,
} satisfies ServerPluginDefinition;
