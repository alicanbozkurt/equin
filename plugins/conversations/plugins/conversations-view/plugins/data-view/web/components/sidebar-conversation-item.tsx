import { useRef, type ReactElement } from "react";
import { useConfig } from "@plugins/config_v2/web";
import {
  ConversationItem,
  conversationTitle,
  convStatusDot,
  convStatusWords,
  ConvStatusDot,
  Item,
  type ConversationItemConv,
} from "@plugins/conversations/plugins/conversation-ui/plugins/item/web";
import { Avatar } from "@plugins/primitives/plugins/avatar/web";
import { statusDotPaintClass } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { useNear } from "@plugins/primitives/plugins/dom/plugins/in-view/web";
import { findScrollParent } from "@plugins/primitives/plugins/dom/plugins/auto-scroll/web";
import { taskShortTitleColumns } from "@plugins/tasks/plugins/task-title/core";
import type { ContributedColumns } from "@plugins/network/plugins/live/core";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import {
  cn,
  ControlSizeProvider,
  useSidebarRailForm,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useOptimisticConversationStatus } from "@plugins/conversations/plugins/conversation-view/plugins/pending-turn/web";
import { conversationListConfig } from "../../shared/config";
import { resolveListTitle } from "../internal/list-title";
import { useHintAnchor } from "@plugins/hints/web";
import { conversationRowAnchor } from "../../core";

/**
 * A row the list names: the item's own fields plus its task (id and current
 * title), the `updatedAt` the shown status is reconciled against, and the
 * fields exposed on rows reaching a task (`$columns` — its short title among
 * them, read with the row, never after it).
 */
type SidebarConv = ConversationItemConv & {
  taskId: string;
  taskTitle: string;
  titleByUser: boolean;
  updatedAt: Date;
  $columns: ContributedColumns;
};

/**
 * One row of the conversations list (every source's `renderRow`), named per the
 * `titleMode` setting (one the user renamed always by its own title). Only
 * this list reads the setting — chips and every other
 * surface keep the conversation title.
 *
 * `useConfig` (not `useConfigResult`): every mode's label is a true name for the
 * row, so the defaults answer of the unreachable-after-boot pending window
 * asserts nothing about the user's data.
 *
 * `muted` dims the title for a source-specific reason (the Queue's blocked rows).
 *
 * Takes any row naming its task — the Queue's full `Conversation` and
 * History's list row alike.
 *
 * The row's status is the one the conversation header shows: `working` from the
 * instant a turn is sent (`useOptimisticConversationStatus`), so the dot and the
 * chip never disagree while the server catches up.
 *
 * The row is named by its body, so the body says the status too ("title —
 * running"), screen-reader only: the dot is colour alone, in the full list and
 * in the icon rail (where the body is the row's whole name and the row is the
 * avatar wearing the dot). Said here, not on the dot, because the dot may sit
 * in the row's `lead`, outside the control the body names.
 */
export function SidebarConversationItem({
  conv: row,
  muted,
  dot,
}: {
  conv: SidebarConv;
  muted?: boolean;
  /** `false`: the host draws the dot as the row's lead ({@link SidebarConversationDot}). */
  dot?: boolean;
}): ReactElement {
  const { titleMode } = useConfig(conversationListConfig);
  const conv = { ...row, status: useOptimisticConversationStatus(row) };
  // The row's hint anchor (an onboarding tour points at the conversation it
  // started).
  const anchorRef = useHintAnchor(conversationRowAnchor.at(row.id));
  return (
    <>
      <ConversationItem
        ref={anchorRef}
        conv={conv}
        layout="line"
        muted={muted}
        dot={dot}
        title={resolveListTitle(
          titleMode,
          conv,
          taskShortTitleColumns.read(row),
        )}
      />
      <span className="sr-only"> — {convStatusWords(conv)}</span>
    </>
  );
}

/**
 * A row's status dot drawn apart from its {@link SidebarConversationItem}
 * (`dot={false}`) — the list's leading glyph, which a list wraps in its
 * expand/collapse disclosure (the Queue's supervisors). The same optimistic
 * status the item paints, so the two never disagree.
 *
 * Its box is the tree disclosure's (`size-5`, the merged variant's icon box),
 * so a row's title starts at the same x whether or not its list draws a
 * disclosure around the dot — and there, box plus the row's glyph gap lands
 * the title on the sidebar nav labels' column, as the item's own dot did.
 *
 * In the sidebar's icon rail (`rail:`) the row is its lead alone, and a bare
 * dot would not say WHICH conversation it is: the lead becomes the
 * conversation's avatar (`Item.Avatar`, as its other rows draw it) wearing the
 * dot — as app-shell's `SidebarStatusMark`. Both forms in one element, so the
 * peek swaps them with no remount. The contributed avatar reads its own live
 * data per conversation (the category avatar), so it is dispatched only while
 * the sidebar is a rail (at rest or peeking, so a hover does not remount it)
 * and the row is near the screen; otherwise the rail form is a plain avatar
 * with the same dot, which reads nothing.
 */
export function SidebarConversationDot({
  conv: row,
}: {
  conv: SidebarConv;
}): ReactElement {
  const conv = { ...row, status: useOptimisticConversationStatus(row) };
  const box = useRef<HTMLElement>(null);
  const railForm = useSidebarRailForm();
  const near = useNear(box, { scrollRoot: findScrollParent });
  return (
    <Center ref={box} className={cn("size-5", rigidClass())}>
      {/* `md`: the dot's own density tier, whatever the list's. */}
      <span className="contents rail:hidden">
        <ControlSizeProvider size="md">
          <ConvStatusDot conv={conv} />
        </ControlSizeProvider>
      </span>
      {/* The rail's glyph box is the 16px avatar tier. */}
      <span className="hidden rail:contents">
        <ControlSizeProvider size="xs">
          {railForm && near ? (
            <Item.Avatar.Dispatch conv={conv} />
          ) : (
            <Avatar
              colorless
              fallbackGlyph={conversationTitle(conv)[0] ?? "?"}
              statusDot={statusDotPaintClass(convStatusDot(conv))}
            />
          )}
        </ControlSizeProvider>
      </span>
    </Center>
  );
}
