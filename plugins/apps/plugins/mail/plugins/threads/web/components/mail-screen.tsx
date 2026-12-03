import { useMemo, useRef, type ReactNode } from "react";
import { useSurfaceShortcuts } from "@plugins/primitives/plugins/shortcuts/web";
import { focusElement } from "@plugins/primitives/plugins/dom/plugins/scroll-reveal/web";
import {
  DataViewSwitcher,
  defineDataView,
  fieldOverrides,
  liveDataSource,
  type DataViewSourceProps,
} from "@plugins/primitives/plugins/data-view/web";
import { useConfigResult } from "@plugins/config_v2/web";
import { mailSortingConfig } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import type {
  DataViewLockedView,
  DataViewReadFailure,
  DataViewSection,
} from "@plugins/primitives/plugins/data-view/core";
import {
  foldResource,
  ResourceError,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  PaneScroll,
  useOpenPane,
  usePaneViewParam,
} from "@plugins/primitives/plugins/pane/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { MailProviderConnect } from "@plugins/apps/plugins/mail/plugins/provider/web";
import { MailProviderChoice } from "@plugins/apps/plugins/mail/plugins/cache/web";
import {
  mailThreads,
  type MailThreadRow,
  type MailThreadsRefusal,
} from "@plugins/apps/plugins/mail/plugins/cache/core";
import {
  labelColor,
  labelOfView,
  labelView,
  MAIL_BUILT_IN_VIEWS,
  MAIL_BUNDLE_VIEWS,
  MAIL_INBOX_VIEW,
  MAIL_INBOX_VIEW_SORTED,
  MAIL_THREADS_SOURCE,
  MAIL_UPCOMING_VIEW,
  MAIL_PENDING_VIEW,
} from "../../core";
import { BundleActions, BundleGlyph, BundleRow } from "./bundle-row";
import type { DataViewFoldGroup } from "@plugins/primitives/plugins/data-view/core";
import {
  threadIdKind,
  type Mailbox,
} from "@plugins/apps/plugins/mail/plugins/provider/core";
import { mailboxLabel, useMailboxes, userLabels } from "../internal/mailboxes";
import { mailThreadPane } from "../panes";
import { useSortFieldOverrides } from "../internal/sort-fields";
import { MailSources, ThreadItemActions, type MailHostProps } from "../slots";
import { MailBulkActions } from "./thread-triage";
import { SectionDoneAll, useMailActions } from "../internal/actions";
import { mailThreadsStepper } from "../internal/stepper";
import { sectionDoneAll } from "../internal/done-all";
import { MailSidebar } from "./mail-sidebar";
import { MAIL_MEASURE, mailToolbar } from "./mail-toolbar";
import {
  MAIL_FILES_FIELD,
  ThreadAvatar,
  ThreadRow,
  type LabelChipInfo,
  type ThreadRowContext,
} from "./thread-row";

// Marker scraped by codegen (data-views.generated.ts). Must live in web/**.
const THREADS_VIEW = defineDataView("mail.threads");

/**
 * Every view's threads: the live window of `mail.threads`, the search box
 * being the provider's own search (`query`, Gmail's operators and all, over
 * the whole mailbox).
 */
const threadsSource = liveDataSource(mailThreads, {
  surface: THREADS_VIEW,
  unscoped: {
    reason:
      "served external from the Mail cache, whose windows the mail provider answers — a custom column is a Postgres side table joined into a routed SQL window, which an external window cannot join",
  },
  searchable: ["query"],
  fixedOrder: {
    reason:
      "the mail provider lists threads newest first, and the app keeps no copy of the mailbox to reorder (design §4)",
  },
});

/** The built-ins as the DataView takes them (their sidebar counts stay here). */
const BUILT_IN_VIEWS: readonly DataViewLockedView[] = MAIL_BUILT_IN_VIEWS.map(
  ({ count: _count, ...view }) => view,
);

const withoutCount = ({
  count: _count,
  ...view
}: (typeof MAIL_BUILT_IN_VIEWS)[number]): DataViewLockedView => view;

/**
 * The same while Mail sorting is on: the Inbox folds into bundles,
 * Upcoming and Pending (the Inbox's mail not sorted yet) join right after
 * it, and each built-in bundle is a view of its own (the sidebar's Bundles).
 */
const BUILT_IN_VIEWS_SORTING: readonly DataViewLockedView[] = [
  withoutCount(MAIL_INBOX_VIEW_SORTED),
  withoutCount(MAIL_UPCOMING_VIEW),
  withoutCount(MAIL_PENDING_VIEW),
  ...BUILT_IN_VIEWS.slice(1),
  ...MAIL_BUNDLE_VIEWS.map(withoutCount),
];

/** The fields the list draws besides the collection's: each row's files. */
const EXTRA_FIELDS = [MAIL_FILES_FIELD];

/** Sent and Drafts are read by who they went to. */
const RECIPIENT_VIEWS = new Set(["sent", "drafts"]);

/** The Mail sorting switch as the pane reads it: on, off, or not known yet. */
type SortingSwitch = boolean | "loading";

/**
 * The Mail app's whole index pane: one view list over the Mail surface's
 * sources (`MailSources` — the threads, and Upcoming while Mail sorting is
 * on), listed by the mail sidebar (its `aside`), with its search box and
 * controls drawn by the mail toolbar.
 */
export function MailScreen(): ReactNode {
  const { state: mailboxes, options } = useMailboxes();
  // Whether Mail sorting is on (Upcoming is listed): "loading" while not
  // known; a failed read of the switch fails the pane, as `useConfig` would.
  const sorting = foldResource(useConfigResult(mailSortingConfig), {
    loading: (): SortingSwitch => "loading",
    error: (err): SortingSwitch => {
      throw err;
    },
    ready: (c): SortingSwitch => c.enabled,
  });
  // The active view, as the pane URL names it (absent: the Inbox, the
  // surface's default) — the URL is derived from what is on screen.
  const viewParamRead = usePaneViewParam(THREADS_VIEW);
  const viewParam = viewParamRead?.value;
  const setViewParam = viewParamRead?.set;
  // The thread open beside the list is the selected row; a row opens its thread.
  const openPane = useOpenPane();
  const openParam = mailThreadPane.useRouteEntry()?.params.threadId;
  const openThreadId =
    openParam === undefined ? undefined : threadIdKind.key(openParam);
  const activeViewId = viewParam?.split("~")[0] ?? MAIL_INBOX_VIEW.id;

  // The label views change only when a label does (name, nesting, colour) —
  // never with its counts, which move with every read mail.
  const labelsKey =
    mailboxes.kind === "ready" ? labelViewsKey(mailboxes.mailboxes) : null;
  const lockedViews = useMemo((): readonly DataViewLockedView[] => {
    const builtIns = sorting === true ? BUILT_IN_VIEWS_SORTING : BUILT_IN_VIEWS;
    if (labelsKey === null) return builtIns;
    const all = JSON.parse(labelsKey) as Mailbox[];
    return [
      ...builtIns,
      ...userLabels(all).map((label) => labelView(label, all)),
    ];
  }, [labelsKey, sorting]);

  const hostProps = useMemo(
    (): MailHostProps => ({
      mailboxes,
      labelOptions: options,
      activeViewId,
      openThreadId,
      threadLink: (threadId) =>
        openPane.to(mailThreadPane, { threadId }, { mode: "push" }),
      sorting: sorting === true,
      openView: (viewId) => {
        if (setViewParam === undefined) {
          throw new Error(
            "MailScreen: the Mail list is outside a pane, so it has no view address to switch",
          );
        }
        setViewParam(viewId, "push");
      },
    }),
    [
      mailboxes,
      options,
      activeViewId,
      openThreadId,
      openPane,
      sorting,
      setViewParam,
    ],
  );

  // /: the search box (e and # are the open thread's: its pane's).
  const root = useRef<HTMLDivElement>(null);
  useSurfaceShortcuts([
    {
      id: "mail.search",
      keys: "/",
      label: "Search mail",
      group: "Mail",
      handler: () => focusSearch(),
    },
    {
      // Where "/" is shifted (German layouts).
      id: "mail.search-shifted",
      keys: "shift+/",
      label: "Search mail",
      group: "Mail",
      handler: () => focusSearch(),
    },
  ]);
  function focusSearch() {
    focusElement(
      root.current?.querySelector<HTMLInputElement>("[data-mail-search] input"),
      { reveal: true },
    );
  }

  // A label view named by the URL waits for the labels, rather than resolve
  // to the Inbox and rewrite the address.
  if (labelOfView(activeViewId) !== null && mailboxes.kind === "loading") {
    return <Loading variant="rows" count={8} />;
  }
  // Upcoming and Pending named by the URL wait for the sorting switch the
  // same way.
  if (
    (activeViewId === MAIL_UPCOMING_VIEW.id ||
      activeViewId === MAIL_PENDING_VIEW.id) &&
    sorting === "loading"
  ) {
    return <Loading variant="rows" count={8} />;
  }
  // The pane has no chrome (the sidebar names the view), so it opens its own
  // one scroll: the DataView never owns one, and its sidebar is sized to it.
  return (
    <PaneScroll>
      <div ref={root} className="contents">
        <DataViewSwitcher
          storageKey={THREADS_VIEW}
          sources={MailSources}
          defaultSource={MAIL_THREADS_SOURCE}
          hostProps={hostProps}
          defaultView={MAIL_INBOX_VIEW.id}
          // Mail opens on the Inbox, never on the last view picked here.
          rememberView={false}
          viewEdits={{ mode: "draft", locked: lockedViews }}
          switcherForm="none"
          toolbar={mailToolbar}
          searchPlaceholder={`Search ${activeName(activeViewId, lockedViews)}`}
          aside={<MailSidebar mailboxes={mailboxes} />}
          measure={MAIL_MEASURE}
        />
      </div>
    </PaneScroll>
  );
}

/**
 * The threads: every view naming no source — the built-ins, the labels, the
 * user's own. Rows are threads, always newest first.
 */
export function ThreadsSource({
  hostProps,
  render,
}: DataViewSourceProps<MailHostProps>): ReactNode {
  const {
    mailboxes,
    labelOptions,
    activeViewId,
    openThreadId,
    threadLink,
    sorting,
    openView,
  } = hostProps;
  const { run } = useMailActions();
  const sortFields = useSortFieldOverrides(mailboxes);
  const now = useMemo(() => new Date(), []);
  const rowCtx = useMemo(
    (): ThreadRowContext => ({
      labels:
        mailboxes.kind === "ready"
          ? labelChips(mailboxes.mailboxes)
          : new Map(),
      viewLabel: labelOfView(activeViewId),
      names: RECIPIENT_VIEWS.has(activeViewId) ? "recipients" : "senders",
      now,
    }),
    [mailboxes, activeViewId, now],
  );
  const overrides = useMemo(
    () =>
      fieldOverrides(mailThreads, {
        from: { width: "12rem" },
        to: { visible: false },
        date: { label: "Received", width: "6rem" },
        mailboxes: {
          label: "Labels",
          optionsResult: labelOptions,
          // The standard tags editor (the tag picker over the labels): the
          // labels it added and removed, as one labels op. Roles are `fixed`
          // options, which it neither offers nor removes.
          onEditValues: (row, next) => {
            const add = next.filter((id) => !row.mailboxes.includes(id));
            const remove = row.mailboxes.filter((id) => !next.includes(id));
            run([row.id], { kind: "labels", add, remove }, { toast: false });
          },
        },
        unread: { visible: false },
        // No starring in Mail (the user's call): never shown, never a rule.
        starred: { visible: false, filterable: false, groupable: false },
        hasAttachment: { label: "Attachment", visible: false },
        query: { visible: false, filterable: false, groupable: false },
        // Drawn by the row itself (a quiet lock / pin by the time).
        locked: { visible: false, groupable: false },
        pinned: { visible: false, groupable: false },
        ...sortFields,
      }),
    [labelOptions, run, sortFields],
  );
  const viewOptions = useMemo(
    () => ({
      list: {
        renderRow: (t: MailThreadRow) => <ThreadRow thread={t} ctx={rowCtx} />,
        // A row's file chip is a link of its own, beside the row's.
        bodyControls: true,
        renderLeading: (t: MailThreadRow) => (
          <ThreadAvatar thread={t} ctx={rowCtx} />
        ),
        lines: 1 as const,
        // A row restacked to three lines (the reader open) leads at its top.
        leadAlign: "start" as const,
        // Each day is one card, as in the prototype.
        frame: "section" as const,
        // j / k open the next / previous thread (marked read as it opens);
        // the open thread's Done steps through the same stepper.
        stepKeys: mailThreadsStepper,
      },
    }),
    [rowCtx],
  );

  // Checkbox selection, its actions in a bar at the foot of the list.
  const inTrash = activeViewId === "trash";
  const selection = useMemo(
    () => ({
      bulkActions: <MailBulkActions inTrash={inTrash} />,
      bar: "bottom" as const,
    }),
    [inTrash],
  );

  // The Inbox's bundle rows (the fold by Bundle): who wrote, how many are
  // new, the newest mail's time, and their own actions.
  const foldBy = useMemo(
    () =>
      sorting
        ? {
            renderRow: (
              group: DataViewFoldGroup<unknown>,
              { open }: { open: boolean },
            ) => <BundleRow group={group} open={open} now={now} />,
            renderLeading: (group: DataViewFoldGroup<unknown>) => (
              <BundleGlyph group={group} />
            ),
            renderActions: (group: DataViewFoldGroup<unknown>) => (
              <BundleActions
                group={group}
                mailboxes={mailboxes}
                openView={openView}
              />
            ),
          }
        : undefined,
    [sorting, now, mailboxes, openView],
  );

  return render<MailThreadRow>({
    source: threadsSource,
    ...(foldBy === undefined ? {} : { foldBy }),
    overrides,
    extraFields: EXTRA_FIELDS,
    viewOptions,
    errorState: refusalState,
    selectedRowId: openThreadId,
    rowActivation: (t) => threadLink(t.id),
    emptyState: (
      <EmptyMail
        inbox={activeViewId === MAIL_INBOX_VIEW.id}
        pending={activeViewId === MAIL_PENDING_VIEW.id}
      />
    ),
    itemActions: ThreadItemActions,
    selection,
    headerActions: doneAllAction,
  });
}

/** Each day's Done all, in its header (what it draws; locked threads kept). */
function doneAllAction(section: DataViewSection<unknown>): ReactNode {
  const target = sectionDoneAll(section);
  return target === null ? null : <SectionDoneAll target={target} />;
}

/** What defines the label views, as one comparable string (counts left out). */
function labelViewsKey(mailboxes: readonly Mailbox[]): string {
  return JSON.stringify(mailboxes.map((m) => ({ ...m, counts: null })));
}

/** Each user label's chip, once per read: its `/` path and its colour. */
export function labelChips(
  all: readonly Mailbox[],
): ReadonlyMap<string, LabelChipInfo> {
  return new Map(
    userLabels(all).map((m) => [
      m.id,
      { name: mailboxLabel(m, all), color: labelColor(m, all) },
    ]),
  );
}

function activeName(id: string, views: readonly DataViewLockedView[]): string {
  return views.find((v) => v.id === id)?.name ?? "mail";
}

/** A refused window, by its code: not connected draws the provider's fix. */
function refusalState(failure: DataViewReadFailure): ReactNode | undefined {
  const { error } = failure;
  if (!(error instanceof ResourceError)) return undefined;
  const code = error.code as MailThreadsRefusal | null;
  if (code === "provider-not-chosen") {
    return <MailProviderChoice message={error.message} />;
  }
  if (code !== "not-connected") return undefined;
  return <MailProviderConnect message={error.message} />;
}

/** Ready, and no thread: the Inbox is done, Pending all sorted; any other view is empty. */
function EmptyMail({
  inbox,
  pending,
}: {
  inbox: boolean;
  pending: boolean;
}): ReactNode {
  return (
    <Center axis="horizontal" className="py-2xl">
      <Stack gap="lg" align="center">
        {inbox ? (
          <span
            aria-hidden
            className="size-27.5 rounded-full"
            style={{
              background:
                "radial-gradient(circle, color-mix(in srgb, #d4854f 80%, var(--card)) 0 38%, color-mix(in srgb, #d4854f 35%, var(--background)) 39% 55%, color-mix(in srgb, #d4854f 14%, var(--background)) 56% 70%, transparent 71%)",
            }}
          />
        ) : null}
        <Stack gap="2xs" align="center">
          <Text variant="heading">
            {inbox ? "All done" : pending ? "All sorted" : "Nothing here"}
          </Text>
          {inbox ? (
            <Text variant="body" tone="faint">
              Nothing needs you right now.
            </Text>
          ) : pending ? (
            <Text variant="body" tone="faint">
              Every mail in the Inbox has been sorted.
            </Text>
          ) : null}
        </Stack>
      </Stack>
    </Center>
  );
}
