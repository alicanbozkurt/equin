import { defineServerContribution } from "@plugins/framework/plugins/server-core/core";
import type { MailSortRule } from "../../core";

/**
 * The open set of built-in sorting rules: a plugin contributes
 * `MailSorting.Rule({ id, match, bundle, extract? })` (data). Stage 1 reads
 * the registry per use; of several matching, the most specific wins
 * (`matchRule`).
 */
export const MailSorting = {
  Rule: defineServerContribution<MailSortRule>("mail.sorting-rule", {
    docLabel: (r) => r.id,
  }),
};
