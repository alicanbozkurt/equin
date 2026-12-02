import type { ReactNode } from "react";
import { useConfig, useSetConfig } from "@plugins/config_v2/web";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { IconButton } from "@plugins/primitives/plugins/icon-button/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import type { DataViewFoldGroup } from "@plugins/primitives/plugins/data-view/core";
import type { MailThreadRow } from "@plugins/apps/plugins/mail/plugins/cache/core";
import {
  labelIsBundled,
  labelOfBundle,
  mailBundlesConfig,
  type MailBundleId,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";
import type { MailboxId } from "@plugins/apps/plugins/mail/plugins/provider/core";
import {
  listTime,
  shortName,
} from "@plugins/apps/plugins/mail/plugins/shell/core";
import { bundleViewId, labelViewId } from "../../core";
import { useDoneAll, useMailActions } from "../internal/actions";
import { doneAllTarget } from "../internal/done-all";
import type { MailboxesState } from "../internal/mailboxes";

const doneAllIcon = symbol("done-all");
const moreIcon = symbol("more-horiz");
const readIcon = symbol("drafts");
const openIcon = symbol("filter-list");
const checkIcon = symbol("check");
const unfoldIcon = symbol("unfold-more");

/** The fold group as the Mail list hands it: its members are threads. */
type BundleGroup = DataViewFoldGroup<unknown>;

const threadsOf = (group: BundleGroup): MailThreadRow[] =>
  group.rows as MailThreadRow[];

/**
 * What a bundle row says after its name (the prototype's `bundleRow`): how
 * many of its loaded conversations are unread, then who wrote them — first
 * names, at most four.
 */
export function BundleSummary({ group }: { group: BundleGroup }): ReactNode {
  const threads = threadsOf(group);
  const unread = threads.filter((t) => t.unread).length;
  const who = [
    ...new Set(
      threads.flatMap((t) =>
        t.participants.length === 0 ? [] : [shortName(t.participants[0]!)],
      ),
    ),
  ];
  const names = who.slice(0, 4).join(", ");
  return (
    <>
      {unread > 0 ? (
        <Text
          variant="caption"
          className="font-semibold text-foreground"
          title={`${unread} unread`}
        >
          {`${unread} new`}
        </Text>
      ) : null}
      {unread > 0 && names !== "" ? " · " : null}
      {names}
    </>
  );
}

/** The bundle row's time: its newest mail's (where the row sits). */
export function BundleTime({
  group,
  now,
}: {
  group: BundleGroup;
  now: Date;
}): ReactNode {
  const fmt = useDateFormatter();
  const newest = threadsOf(group)[0];
  if (newest === undefined) return null;
  return (
    <Text variant="caption" tone="faint" className="tabular-nums">
      {listTime(newest.date, now, fmt)}
    </Text>
  );
}

/**
 * A bundle row's own actions (its hover cluster, the prototype's): ⋯ —
 * Show as a bundle (a label's), Mark all as read, Open as a view (a label:
 * Open label) — and Done all, with Undo. Both act on the row's members as
 * the list has loaded them — exactly what the row counts, open or closed —
 * never older mail of the bundle the list has not loaded (`doneAllTarget`,
 * the rule a day's Done all shares).
 */
export function BundleActions({
  group,
  mailboxes,
  openView,
}: {
  group: BundleGroup;
  mailboxes: MailboxesState;
  openView: (viewId: string) => void;
}): ReactNode {
  const { run } = useMailActions();
  const doneAll = useDoneAll();
  const threads = threadsOf(group);
  const value = group.valueKey;
  const target = doneAllTarget(threads);
  const unread = threads.filter((t) => t.unread).map((t) => t.id);
  const label = labelOfBundle(value);
  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <IconButton icon={moreIcon} label={`${group.label} options`} />
          }
        />
        <DropdownMenuContent align="end">
          {label !== null ? (
            <>
              <LabelBundleToggle label={label} mailboxes={mailboxes} />
              <DropdownMenuSeparator />
            </>
          ) : null}
          <DropdownMenuItem
            disabled={unread.length === 0}
            onClick={() => run(unread, { kind: "read", unread: false })}
          >
            <Icon icon={readIcon} />
            Mark all as read
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              openView(
                label !== null
                  ? labelViewId(label as MailboxId)
                  : bundleViewId(value as MailBundleId),
              )
            }
          >
            <Icon icon={openIcon} />
            {label !== null ? "Open label" : "Open as a view"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      {target !== null ? (
        <IconButton
          icon={doneAllIcon}
          label="Done all"
          tooltip={`Done all: the ${target.ids.length} conversation${target.ids.length === 1 ? "" : "s"} in ${group.label}`}
          onClick={() => doneAll(target)}
        />
      ) : null}
    </>
  );
}

/**
 * A label's "Show as a bundle" switch (the bundle row's and the sidebar
 * label's ⋯ menu): its own setting in `mail-bundles`, written for this label
 * — a sub-label follows it unless it has its own. Mail re-folds at once (the
 * bundle is read from the labels and the setting, never stored).
 */
export function LabelBundleToggle({
  label,
  mailboxes,
}: {
  label: string;
  mailboxes: MailboxesState;
}): ReactNode {
  const settings = useConfig(mailBundlesConfig);
  const setConfig = useSetConfig(mailBundlesConfig);
  const on =
    mailboxes.kind === "ready" &&
    labelIsBundled(label, mailboxes.byId as never, settings);
  return (
    <DropdownMenuItem
      onClick={() => setConfig("labels", { ...settings.labels, [label]: !on })}
    >
      <Icon icon={on ? checkIcon : unfoldIcon} />
      Show as a bundle
    </DropdownMenuItem>
  );
}
