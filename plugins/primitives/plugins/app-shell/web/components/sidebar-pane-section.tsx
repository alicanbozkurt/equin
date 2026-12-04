import { Icon } from "@plugins/ui/plugins/icons/web";
import type { IconRef } from "@plugins/ui/plugins/icons/core";
import {
  Separator,
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  useSidebarRailAtRest,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { Inset } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { type ComponentType, type ReactNode } from "react";
import {
  useCollapsible,
  CollapsibleChevron,
  FoldMotion,
} from "@plugins/primitives/plugins/collapsible/web";

/**
 * A collapsible sidebar section: its heading (icon, title, an optional extra
 * such as a "+", the fold chevron) over its rows. In the icon rail (`rail:`)
 * the heading is a hairline — the rail lists places to go, its rows draw
 * their glyph alone (folded or not), and the heading's words, "+" and fold
 * are the peek's.
 */
export function SidebarPaneSection({
  icon,
  title,
  labelExtra: LabelExtra,
  defaultOpen = true,
  children,
}: {
  icon: IconRef;
  title: string;
  labelExtra?: ComponentType;
  defaultOpen?: boolean;
  children: ReactNode;
}) {
  const { open, triggerControlProps, contentProps } = useCollapsible({
    defaultOpen,
    // A sidebar's sections have distinct titles: the title names the fold.
    keep: `sidebar-section:${title}`,
  });
  // At rest in the icon rail the fold trigger is the peek's (a hairline here),
  // so a section folded in the full sidebar still lists its rows' glyphs; the
  // peek shows the fold as the user left it.
  const railAtRest = useSidebarRailAtRest();
  return (
    // In the icon rail the sections stack at their content's height (a
    // glyph column, under one another) rather than sharing the height.
    // eslint-disable-next-line layout/no-adhoc-layout -- shadcn SidebarGroup is the flex-column clip container for a collapsible section; flex/min-h-0/overflow-hidden configure the third-party component's own box, not a primitive boundary
    <SidebarGroup className="flex min-h-0 flex-1 flex-col overflow-hidden rail:flex-none">
      <Inset y="sm" className="hidden rail:block">
        <Separator />
      </Inset>
      <SidebarGroupLabel
        // eslint-disable-next-line layout/no-adhoc-layout -- shrink-0 keeps the label row rigid inside shadcn SidebarGroup's flex column
        className="group/label shrink-0 cursor-pointer gap-sm select-none hover:text-sidebar-foreground rail:hidden"
        {...triggerControlProps}
      >
        <Icon icon={icon} className="size-4" />
        {title}
        {LabelExtra && <LabelExtra />}
        <CollapsibleChevron open={open} className="ml-auto size-4" />
      </SidebarGroupLabel>
      <FoldMotion
        {...contentProps}
        open={contentProps.open || railAtRest}
        // eslint-disable-next-line layout/no-adhoc-layout -- the fold box is the section's flexible cell in SidebarGroup's flex column (the fold caps its height, so its siblings take the room back as it closes); the body inside fills it
        className="flex min-h-0 flex-1 flex-col"
      >
        <SidebarGroupContent
          // eslint-disable-next-line layout/no-adhoc-layout -- shadcn SidebarGroupContent is the flexible scrolling body of the section; flex/min-h-0/overflow-hidden configure the third-party component's own box
          className="min-h-0 flex flex-1 flex-col overflow-hidden"
        >
          {children}
        </SidebarGroupContent>
      </FoldMotion>
    </SidebarGroup>
  );
}
