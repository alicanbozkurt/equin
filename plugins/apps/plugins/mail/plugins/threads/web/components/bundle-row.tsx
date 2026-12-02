import type { ReactNode } from "react";
import { useConfig, useSetConfig } from "@plugins/config_v2/web";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  cn,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { IconButton } from "@plugins/primitives/plugins/icon-button/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { DataViewIdentityGlyph } from "@plugins/primitives/plugins/data-view/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import {
  formatSectionCount,
  type DataViewFoldGroup,
} from "@plugins/primitives/plugins/data-view/core";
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
import { MailRowGrid } from "./thread-row";

const doneAllIcon = symbol("done-all");
const moreIcon = symbol("more-horiz");
const readIcon = symbol("drafts");
const openIcon = symbol("filter-list");
const checkIcon = symbol("check");
const unfoldIcon = symbol("unfold-more");
const chevronIcon = symbol("chevron-right");

/** The fold group as the Mail list hands it: its members are threads. */
type BundleGroup = DataViewFoldGroup<unknown>;

const threadsOf = (group: BundleGroup): MailThreadRow[] =>
  group.rows as MailThreadRow[];

/**
 * A bundle's row (DataView's `foldBy.renderRow`): the thread row's own grid
 * (`MailRowGrid`), so it lines up with the mail around it — its name and
 * count where a sender is, how many of its loaded conversations are unread
 * and who wrote them (first names, at most four) where a subject is, a faint
 * chevron among the marks, its newest mail's time where a time is.
 */
export function BundleRow({
  group,
  open,
  now,
}: {
  group: BundleGroup;
  open: boolean;
  now: Date;
}): ReactNode {
  const fmt = useDateFormatter();
  const threads = threadsOf(group);
  const unread = threads.filter((t) => t.unread).length;
  const names = [
    ...new Set(
      threads.flatMap((t) =>
        t.participants.length === 0 ? [] : [shortName(t.participants[0]!)],
      ),
    ),
  ]
    .slice(0, 4)
    .join(", ");
  const newest = threads[0];
  return (
    <MailRowGrid
      who={
        <>
          <Text variant="label" className="font-medium text-muted-foreground">
            {group.label}
          </Text>
          <Text
            variant="caption"
            tone="faint"
            className={cn("tabular-nums", rigidClass())}
            aria-label={`${formatSectionCount(group.count)} conversations`}
          >
            {formatSectionCount(group.count)}
          </Text>
        </>
      }
      subject={
        <Line>
          <Text variant="label" tone="faint">
            {unread > 0 ? (
              <span className="font-medium text-foreground">{`${unread} new`}</span>
            ) : null}
            {unread > 0 && names !== "" ? " · " : null}
            {names}
          </Text>
        </Line>
      }
      // Stacked (the reader open beside the list) it would be a line of its
      // own: the row's lift says it is open there.
      marksWideOnly
      marks={
        <Icon
          icon={chevronIcon}
          aria-hidden
          className={cn(
            "size-3.5 text-faint-foreground transition-transform motion-reduce:transition-none",
            open && "rotate-90",
          )}
        />
      }
      time={
        newest === undefined ? null : (
          <Text variant="caption" tone="faint" className="tabular-nums">
            {listTime(newest.date, now, fmt)}
          </Text>
        )
      }
    />
  );
}

/** A bundle's glyph in an avatar's box (DataView's `foldBy.renderLeading`):
 *  its icon, in its colour, where a thread row has its sender's initials. */
export function BundleGlyph({ group }: { group: BundleGroup }): ReactNode {
  return (
    <Center axis="both" aria-hidden className={cn("size-6", rigidClass())}>
      <DataViewIdentityGlyph identity={group.identity} />
    </Center>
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
