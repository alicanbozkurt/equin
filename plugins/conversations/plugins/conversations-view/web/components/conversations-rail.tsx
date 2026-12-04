import { useRef, type ReactElement, type ReactNode } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import type { LiveRowsCollection } from "@plugins/network/plugins/live/core";
import { ResourceErrorInline } from "@plugins/network/plugins/live/plugins/live-state/web";
import { conversationsActive } from "@plugins/tasks/plugins/tasks-core/core";
import {
  conversationTitle,
  convStatusDot,
  Item,
} from "@plugins/conversations/plugins/conversation-ui/plugins/item/web";
import { Avatar } from "@plugins/primitives/plugins/avatar/web";
import { statusDotPaintClass } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { useNear } from "@plugins/primitives/plugins/dom/plugins/in-view/web";
import { findScrollParent } from "@plugins/primitives/plugins/dom/plugins/auto-scroll/web";
import { useOptimisticConversationStatus } from "@plugins/conversations/plugins/conversation-view/plugins/pending-turn/web";
import { activationProps } from "@plugins/primitives/plugins/link-gesture/web";
import type { LinkTarget } from "@plugins/primitives/plugins/link-gesture/core";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { Scroll } from "@plugins/primitives/plugins/css/plugins/scroll/web";
import {
  ControlSizeProvider,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarRailCell,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useConversationLinks } from "./use-conversation-links";
import { railConversations } from "../internal/rail-order";

type ActiveConversation =
  typeof conversationsActive extends LiveRowsCollection<infer R> ? R : never;

/**
 * The Conversations section in the sidebar's icon rail (app-shell, "The icon
 * rail"): every live conversation as its avatar wearing its status dot —
 * running first, then starting, then waiting on you — the one open in this
 * surface marked,
 * each still opening as its row does (a link: ⌘-click opens a browser tab).
 * The view switcher, sections and the ended conversations are the peek's.
 *
 * The rail reads the live set itself rather than the Queue's rows: the Queue's
 * sections (Pinned, the user's own, Done paging) are a list's arrangement,
 * and the rail asks only what is live now. No hairline of its own (the full
 * list's): the avatars — discs wearing a dot — already read apart from the nav
 * glyphs above, and a reorder header there draws its own (two read as a bug).
 */
export function ConversationsRail(): ReactNode {
  const result = useLive(conversationsActive);
  const { activeId, linkTo } = useConversationLinks();
  switch (result.status) {
    // Loading and failed are rail cells: their mark on the rail's axis.
    case "loading":
      return (
        <SidebarRailCell>
          <Loading variant="rows" count={1} />
        </SidebarRailCell>
      );
    case "error":
      return (
        <SidebarRailCell>
          <ResourceErrorInline
            variant="icon"
            subject="the conversations"
            error={result.error}
            refetch={result.refetch}
          />
        </SidebarRailCell>
      );
    case "ready":
      break;
  }
  const rows = railConversations(result.data);
  return (
    <Scroll axis="y" fill>
      <SidebarMenu>
        {rows.map((conv) => (
          <RailConversation
            key={conv.id}
            conv={conv}
            active={conv.id === activeId}
            target={linkTo(conv.id)}
          />
        ))}
      </SidebarMenu>
    </Scroll>
  );
}

/** The status a rail row's name says, beside its title (the dot's colour, in words). */
function statusWords(conv: ActiveConversation): string {
  if (conv.statusUnverifiedSince !== null) return "status unknown";
  switch (conv.status) {
    case "working":
      return "running";
    case "waiting":
      return "waiting on you";
    case "starting":
      return "starting";
    case "gone":
      return "disconnected";
    case "done":
      return "closed";
  }
}

/**
 * One conversation in the rail: its avatar (the `Item.Avatar` a conversation
 * row draws, its status dot at the corner) in a rail row, named by its title
 * and its status. The status is the optimistic one the full list paints, so
 * the two never disagree while a sent turn reaches the server.
 *
 * The avatar is dispatched only while the row is near the screen: a
 * contributed avatar reads its own live data per conversation (the category
 * avatar), and the rail stays mounted, hidden, beside the full list — so
 * without the gate every live conversation held a subscription in every
 * agent-manager tab, rail or not (the precedent: `ConversationItem`'s chips,
 * task-1795742359-a0a1us). A row not near draws a plain avatar with the same
 * dot, which reads nothing.
 *
 * Out of the tab order (as the shell's `"icon"` glyph): keyboard focus in the
 * rail peeks it, which hides the rail form and would drop the focus. Tab
 * reaches the full list once peeking.
 */
function RailConversation({
  conv: row,
  active,
  target,
}: {
  conv: ActiveConversation;
  active: boolean;
  target: LinkTarget;
}): ReactElement {
  const conv = { ...row, status: useOptimisticConversationStatus(row) };
  const title = conversationTitle(conv);
  const label = `${title} — ${statusWords(conv)}`;
  const box = useRef<HTMLButtonElement>(null);
  const near = useNear(box, { scrollRoot: findScrollParent });
  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        ref={box}
        isActive={active}
        title={label}
        aria-label={label}
        tabIndex={-1}
        {...activationProps(target)}
      >
        {/* The rail's glyph box is the 16px avatar tier (as a status mark's). */}
        <ControlSizeProvider size="xs">
          {near ? (
            <Item.Avatar.Dispatch conv={conv} />
          ) : (
            <Avatar
              colorless
              fallbackGlyph={title[0] ?? "?"}
              statusDot={statusDotPaintClass(convStatusDot(conv))}
            />
          )}
        </ControlSizeProvider>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
