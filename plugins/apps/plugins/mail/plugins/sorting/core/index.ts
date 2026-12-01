export {
  labelBundle,
  labelOfBundle,
  MAIL_BUNDLES,
  type MailBundle,
  type MailBundleId,
} from "./internal/bundles";
export {
  listIdOf,
  MAIL_FACT_KINDS,
  matchRule,
  ruleMatches,
  senderKeyOf,
  type MailFactKind,
  type MailSortRule,
  type MailSortRuleMatch,
} from "./internal/rules";
export {
  isSortable,
  labelIsBundled,
  MEMO_AGREE_MIN,
  stage1,
  threadDerived,
  threadLabelBundle,
  type MailBundleSettings,
  type MailMessageSort,
  type MailSenderMemo,
  type MailSenderRule,
  type MailSortBy,
  type MailSortState,
} from "./internal/sort";
export { mailBundlesConfig, mailSortingConfig } from "./internal/config";
