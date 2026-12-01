import { useEffect, useId, useRef } from "react";
import type { IconRef } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { fillClasses } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { useIsPhone } from "@plugins/primitives/plugins/dom/plugins/input-mode/web";
import { useResizeObserver } from "@plugins/primitives/plugins/dom/plugins/element-size/web";
import {
  KeyboardDock,
  useKeyboardInset,
} from "@plugins/primitives/plugins/dom/plugins/viewport-insets/web";
import { useTabs } from "@plugins/apps-core/plugins/tabs/web";
import { setDock } from "../internal/dock";
import { FAB_SIZE } from "../internal/place";

/** One destination of a {@link PhoneTabBar}. */
export interface PhoneTab {
  id: string;
  label: string;
  icon: IconRef;
  /** The destination shown now: drawn selected (`aria-current`). */
  active: boolean;
  onSelect: () => void;
}

/**
 * An app's bottom tab bar on a phone: its few top-level destinations as
 * labelled icons in the thumb's reach, and at its end the slot the phone
 * action button (⋯) docks into — so the ⋯ stops floating over the app and
 * becomes the bar's last cell. Drawn only on a phone (`useIsPhone`); on a
 * wider window it renders nothing, so an app renders it unconditionally as
 * the last block of its layout's column, and keeps its own desktop navigation
 * (a sidebar) beside it.
 *
 * In flow, not fixed: the column above ends at its top edge, and it keeps the
 * home bar's room under itself (`KeyboardDock`). Hidden while the on-screen
 * keyboard is up — the user is typing, not navigating.
 *
 * Optional: an app without one keeps the floating ⋯.
 */
export function PhoneTabBar({
  tabs,
  label,
}: {
  tabs: readonly PhoneTab[];
  /** The navigation's accessible name ("Agent manager sections"). */
  label: string;
}) {
  const isPhone = useIsPhone();
  const typing = useKeyboardInset() > 0;
  // A bar in an embedded tab set (an AppEmbed, the website's demo) scrolls
  // with the page around it, so its slot is no place for the page's button:
  // it draws its bar without the slot, and the button floats.
  const { contained } = useTabs();
  if (!isPhone || typing) return null;
  return <TabBar tabs={tabs} label={label} dock={!contained} />;
}

/**
 * Publish bar `owner`'s slot for the button. Only a slot wholly on screen
 * docks it: a bar that draws no box (its tab kept alive behind another), or
 * one laid out past the viewport's edge, withdraws its slot, so the button
 * never follows it off screen — it floats instead.
 */
function publishSlot(owner: string, slot: HTMLElement | null): void {
  if (!slot) {
    setDock(owner, null);
    return;
  }
  const r = slot.getBoundingClientRect();
  const onScreen =
    r.width > 0 &&
    r.top >= 0 &&
    r.left >= 0 &&
    r.bottom <= window.innerHeight + 0.5 &&
    r.right <= window.innerWidth + 0.5;
  setDock(owner, onScreen ? { left: r.left, top: r.top } : null);
}

function TabBar({
  tabs,
  label,
  dock,
}: {
  tabs: readonly PhoneTab[];
  label: string;
  /** Keep the slot the page's button docks into. */
  dock: boolean;
}) {
  const owner = useId();
  const barRef = useRef<HTMLElement>(null);
  const slotRef = useRef<HTMLSpanElement>(null);
  // The slot's place on screen, published for the button. Measured when the
  // bar's box changes and when the window does (the bar keeps its size while
  // moving with the window's bottom edge).
  useResizeObserver(
    barRef,
    () => () => publishSlot(owner, dock ? slotRef.current : null),
  );
  useEffect(() => {
    if (!dock) return;
    const onResize = () => publishSlot(owner, slotRef.current);
    window.addEventListener("resize", onResize);
    return () => {
      window.removeEventListener("resize", onResize);
      setDock(owner, null);
    };
  }, [owner, dock]);

  return (
    <KeyboardDock className="border-t border-border bg-background">
      <Stack
        ref={barRef}
        as="nav"
        aria-label={label}
        direction="row"
        gap="none"
        align="center"
        data-phone-tab-bar=""
      >
        {tabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            aria-current={tab.active ? "page" : undefined}
            className={cn(
              fillClasses("x"),
              "h-[60px]",
              tab.active ? "text-foreground" : "text-muted-foreground",
            )}
            onClick={tab.onSelect}
          >
            <Stack direction="col" align="center" gap="2xs">
              <Icon icon={tab.icon} active={tab.active} className="size-6" />
              <Text variant="caption">{tab.label}</Text>
            </Stack>
          </button>
        ))}
        {/* The ⋯ docks here: a cell of the bar's height, the button's
            width, kept empty — the button is drawn over it by the overlay. */}
        {dock && (
          <span
            ref={slotRef}
            aria-hidden
            className={cn(rigidClass(), "h-[60px]")}
            style={{ width: FAB_SIZE + 8 }}
          />
        )}
      </Stack>
    </KeyboardDock>
  );
}
