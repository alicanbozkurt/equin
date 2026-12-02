import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { ConfigV2 } from "@plugins/config_v2/server";
import { MailRowDerivers } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { mailBundlesConfig, mailSortingConfig } from "../core";
import { sortingDeriver } from "./internal/deriver";
import { watchSortingSettings } from "./internal/watch";
import { mailUpcomingServed } from "./internal/upcoming";
import { mailSortingHoldExpiredJob } from "./internal/hold";
import { resortStaleWarmup } from "./internal/resort";

export { MailSorting } from "./internal/rules-slot";
export { replayStage1, sortingEnabled } from "./internal/deriver";
export {
  accountAddress,
  batchItems,
  outcomeOf,
  queueForModel,
  type BatchItem,
  type QueuedSort,
  type SortOutcome,
} from "./internal/stage2";
export { MODEL_BATCH_MAX } from "./internal/model-input";
export {
  _mailMessageSorts,
  _mailSenderMemo,
  _mailSenderRules,
} from "./internal/tables";

export default {
  description:
    "Mail v2 sorting, server half: the mail_message_sorts, mail_sender_memo and mail_sender_rules tables (user data, kept in backups and forks), the MailSorting.Rule slot for built-in sender rules (data), and the Mail cache's row deriver — stage 1 on every summary the cache reads (each received message outside Spam and Trash sorted once from the user's rule for its sender, the most specific built-in rule or a settled sender memo; otherwise left sorting for stage 2) and the Bundle / Needs you / Sorting columns of every thread row (a bundled Gmail label first, else the newest sorted message's bundle). And mail.upcoming: the dated things in the sorted mail (a booking, an invitation, a deadline, a bill or renewal with its date, a delivery with its ETA — never an offer), each with its cached message's sender and whether it is Done, soonest first, re-read on every change the Mail cache announces. All behind Settings → Config → mail-sorting (off), with the mail-bundles setting for which labels act as bundles.",
  contributions: [
    ConfigV2.Register({ descriptor: mailSortingConfig }),
    ConfigV2.Register({ descriptor: mailBundlesConfig }),
    MailRowDerivers.Deriver(sortingDeriver),
    ...mailUpcomingServed.declare,
  ],
  register: [mailSortingHoldExpiredJob, resortStaleWarmup],
  onReady: watchSortingSettings,
} satisfies ServerPluginDefinition;
