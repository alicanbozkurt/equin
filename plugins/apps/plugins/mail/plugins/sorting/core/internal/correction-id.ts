import { defineIdKind, type IdOf } from "@plugins/ids/core";

/** One "Move to another bundle" (`msortfix-…`): what its Undo names. */
export const mailSortCorrectionIdKind = defineIdKind({
  prefix: "msortfix",
  label: "Mail sort correction",
});
export type MailSortCorrectionId = IdOf<typeof mailSortCorrectionIdKind>;
