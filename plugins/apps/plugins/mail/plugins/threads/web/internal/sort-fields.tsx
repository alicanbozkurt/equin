import { useMemo } from "react";
import { useConfig } from "@plugins/config_v2/web";
import type {
  FieldOption,
  FieldOverride,
} from "@plugins/primitives/plugins/data-view/core";
import { labelColor } from "../../core";
import { userLabels } from "./mailboxes";
import type { MailThreadRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import {
  labelBundle,
  labelOfBundle,
  MAIL_BUNDLES,
  mailSortingConfig,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";
import type { MailboxesState } from "./mailboxes";

const BUILT_IN_LABELS = new Map(MAIL_BUNDLES.map((b) => [b.id, b.label]));

/** Every bundle value as an option: the built-ins, then each user label's `l:<id>`. */
function bundleOptions(mailboxes: MailboxesState): FieldOption[] {
  const builtIns: FieldOption[] = MAIL_BUNDLES.map((b) => ({
    value: b.id,
    label: b.label,
    icon: b.icon,
    hint: b.description,
  }));
  if (mailboxes.kind !== "ready") return builtIns;
  return [
    ...builtIns,
    ...userLabels(mailboxes.mailboxes).map((m): FieldOption => {
      const color = labelColor(m, mailboxes.mailboxes);
      return {
        value: labelBundle(m.id),
        label: m.name,
        ...(color === null ? {} : { swatch: color }),
      };
    }),
  ];
}

/** How a bundle value reads: a built-in's name, a bundled label's name. */
function bundleName(bundle: string, mailboxes: MailboxesState): string {
  const label = labelOfBundle(bundle);
  if (label === null) return BUILT_IN_LABELS.get(bundle as never) ?? bundle;
  if (mailboxes.kind !== "ready") return "";
  return mailboxes.byId.get(label as never)?.name ?? "";
}

const HIDDEN: FieldOverride<MailThreadRow> = {
  visible: false,
  filterable: false,
  groupable: false,
};

/**
 * The sort's thread fields (Mail v2 design §1.5) as the list presents them:
 * Bundle (named — a built-in bundle's name, a bundled label's), Needs you
 * and Sorting, hidden by default (the Inbox's fold, a later step, reads
 * them). While sorting is off (Settings → Config → mail-sorting) they are
 * empty, so they are not offered at all.
 */
export function useSortFieldOverrides(
  mailboxes: MailboxesState,
): Record<
  "bundle" | "fold" | "needsYou" | "sortState",
  FieldOverride<MailThreadRow>
> {
  const { enabled } = useConfig(mailSortingConfig);
  return useMemo(() => {
    if (!enabled)
      return {
        bundle: HIDDEN,
        fold: HIDDEN,
        needsYou: HIDDEN,
        sortState: HIDDEN,
      };
    return {
      // The Inbox's fold by bundle (`MAIL_INBOX_FOLD`): named as the bundle
      // rows are, never offered as a rule of its own.
      fold: {
        label: "Folds under",
        visible: false,
        filterable: false,
        groupable: false,
        cell: (row) =>
          row.fold === null ? null : bundleName(row.fold, mailboxes),
        optionsResult: { status: "ready", options: bundleOptions(mailboxes) },
      },
      bundle: {
        label: "Bundle",
        visible: false,
        cell: (row) =>
          row.bundle === null ? null : bundleName(row.bundle, mailboxes),
        // Its values as the Inbox's bundle rows, a group header and the
        // filter name them: a built-in's name and glyph, a label's name and
        // colour.
        optionsResult: { status: "ready", options: bundleOptions(mailboxes) },
      },
      needsYou: { label: "Needs you", visible: false },
      sortState: { label: "Sorting", visible: false },
    };
  }, [enabled, mailboxes]);
}
