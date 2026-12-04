import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useInSidebarPanel,
  useSidebar,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import type { IconRef } from "@plugins/ui/plugins/icons/core";
import { Pin } from "@plugins/primitives/plugins/css/plugins/pin/web";
import { fillClasses } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Inline } from "@plugins/primitives/plugins/css/plugins/inline/web";
import {
  useOpenPane,
  usePaneMatch,
} from "@plugins/primitives/plugins/pane/web";
import type {
  AppShellSidebarItem,
  AppShellSidebarNav,
  SidebarNavTarget,
} from "./app-shell-layout";

/**
 * A sidebar row's glyph inside a `SidebarMenuButton`: `--sidebar-icon` at
 * rest, the row's text colour while hovered or active. The shell's nav rows
 * wear it, and so does a region's own row of glyphs (File explorer's places
 * rail), so the two cannot drift.
 */
export const SIDEBAR_NAV_ICON_CLASS =
  "size-sidebar-icon text-sidebar-icon group-hover/menu-button:text-current group-data-active/menu-button:text-current";

/**
 * Renders one sidebar-slot contribution: a nav entry through the shell's own
 * row, a custom region as its component. `AppShellLayout` renders its sidebar
 * slot through this, and so must any other host that paints a sidebar slot
 * (e.g. the Pages tree pane) — so an entry looks the same wherever it appears.
 */
export function SidebarItem(item: AppShellSidebarItem) {
  // Only a sidebar panel can be a rail; a host painting the slot elsewhere
  // (a pane) draws the full form alone.
  const inSidebar = useInSidebarPanel();
  if (item.component) {
    const Comp = item.component;
    if (item.rail === "self" || !inSidebar) return <Comp />;
    // Both forms mounted, the `rail:` variant (a container query on the
    // sidebar's width) picks: the peek widens the sidebar and swaps them
    // with no remount.
    const Rail = item.rail === "icon" ? null : item.rail;
    return (
      <>
        <div className="contents rail:hidden">
          <Comp />
        </div>
        <div className="hidden rail:contents">
          {Rail === null ? (
            <SidebarRailIcon icon={item.icon} title={item.title} />
          ) : (
            <Rail />
          )}
        </div>
      </>
    );
  }
  if (item.opens) return <SidebarNavOpensItem {...item} target={item.opens} />;
  return <SidebarNavRow {...item} onClick={item.onClick} isActive={false} />;
}

/**
 * A region's starting-point rail form (`rail: "icon"`): its contribution icon
 * as a rail row whose click peeks the full sidebar open, where the region is.
 */
function SidebarRailIcon({ icon, title }: { icon: IconRef; title: string }) {
  const { rail } = useSidebar();
  return (
    <SidebarNavRow
      icon={icon}
      title={title}
      isActive={false}
      onClick={rail.peekNow}
      // Out of the tab order: keyboard focus anywhere in the rail peeks it,
      // which hides this glyph — focus landing here would be dropped. Tab
      // reaches the region's full form once peeking.
      tabIndex={-1}
    />
  );
}

/**
 * The `opens` arm: opens its pane as the route root, and is active while the
 * surface's root pane is that pane. A component of its own so only these rows
 * read the route (an `onClick` row neither needs it nor re-renders with it).
 *
 * Read off the surface's MATCH, not the raw route: at the app's bare root the
 * route is empty and the match is the app's index pane, so an entry opening
 * the index is current there. An index pane is the parent of every pane opened
 * from scratch below it (it owns no URL segment, so it heads their chain), so
 * its entry is current only while nothing but peeks follows it — else the
 * landing entry would stay lit beside the entry of whatever was opened under it.
 * A pinned index (its app's master column) stays current whatever follows: it
 * is still the list being shown.
 */
function SidebarNavOpensItem({
  target,
  ...item
}: AppShellSidebarNav & { target: SidebarNavTarget }) {
  const panes = usePaneMatch()?.panes ?? [];
  const openPane = useOpenPane();
  const root = panes[0]?.pane;
  const isActive =
    root === target.pane._internal &&
    (!root.appIndex || root.pinned || panes.slice(1).every((p) => p.pane.peek));
  return (
    <SidebarNavRow
      {...item}
      isActive={isActive}
      {...openPane.link(target.pane, target.params, { mode: "root" })}
    />
  );
}

/**
 * The one rendering of a sidebar nav entry. The shell draws every
 * `AppShellSidebarNav` contribution through this, so two nav rows cannot differ
 * in inset, height, icon size or hover — a contributor supplies data, never
 * chrome. The rail inset comes from `SidebarMenu` itself (`rail-follow`), not
 * from a class written here; the row's height, padding, icon size and icon
 * gap are the sidebar-metrics theme tokens, and its label is the `label` type
 * role (both through `SidebarMenuButton`).
 *
 * The icon wears `--sidebar-icon` at rest (the row's own text colour unless a
 * theme quiets it) and the row's text colour while the row is hovered or
 * active.
 */
function SidebarNavRow({
  icon,
  title,
  badge: Badge,
  trail: Trail,
  isActive,
  onClick,
  onAuxClick,
  onMouseDown,
  tabIndex,
}: Pick<AppShellSidebarNav, "icon" | "title" | "badge" | "trail"> &
  // The row's click gesture: a plain `onClick`, or a pane link's click /
  // aux-click / mousedown trio (see primitives/link-gesture).
  Pick<
    React.ComponentProps<"button">,
    "onClick" | "onAuxClick" | "onMouseDown" | "tabIndex"
  > & {
    isActive: boolean;
  }) {
  const iconClass = SIDEBAR_NAV_ICON_CLASS;
  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <SidebarMenuButton
          onClick={onClick}
          onAuxClick={onAuxClick}
          onMouseDown={onMouseDown}
          tabIndex={tabIndex}
          isActive={isActive}
        >
          {Badge ? (
            <span className="relative">
              <Icon icon={icon} active={isActive} className={iconClass} />
              <Pin to="top-right" offset="2xs" outset decorative>
                <Badge />
              </Pin>
            </span>
          ) : (
            <Icon icon={icon} active={isActive} className={iconClass} />
          )}
          {Trail ? (
            <>
              <span className={`${fillClasses("x")} truncate`}>{title}</span>
              <Inline gap="xs" className={rigidClass()}>
                <Trail />
              </Inline>
            </>
          ) : (
            <span>{title}</span>
          )}
        </SidebarMenuButton>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
