import { defineIdKind, type IdOf } from "@plugins/ids/core";

/** One unsubscribe request (`munsub-…`): what its Undo and its job name. */
export const mailUnsubscribeIdKind = defineIdKind({
  prefix: "munsub",
  label: "Mail unsubscribe",
});
export type MailUnsubscribeId = IdOf<typeof mailUnsubscribeIdKind>;
