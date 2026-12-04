import { useState } from "react";
import { useSurfaceFocused } from "@plugins/apps-core/plugins/tabs/web";
import {
  Avatar,
  AvatarPresentationProvider,
} from "@plugins/primitives/plugins/avatar/web";
import { ControlPanelPopover } from "@plugins/primitives/plugins/css/plugins/control-panel/web";
import { ResourceErrorInline } from "@plugins/network/plugins/live/plugins/live-state/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { RingMeter } from "@plugins/primitives/plugins/css/plugins/meter/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import {
  Rigid,
  rigidClass,
} from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  cn,
  ControlSizeProvider,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useNow } from "@plugins/primitives/plugins/relative-time/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  limitReached,
  viewUsageWindow,
  type ClaudeUsageRead,
} from "../../core";
import {
  settleAccountMenuRequest,
  useAccountMenuRequested,
} from "../internal/account-menu";
import {
  accountViews,
  activeAccountView,
  type AccountView,
} from "../internal/account-views";
import {
  formatResets,
  USAGE_WINDOWS,
  windowElapsed,
} from "../internal/claude-usage";
import { useClaudeCodeRowInputs } from "../internal/use-claude-code-row";
import { LEVEL_CLASS, PACE_LABEL } from "./account-head";
import { AccountSpendGlance } from "./account-spend-glance";
import { ClaudeAccountMenu } from "./claude-accounts";
import { USAGE_TONE, UsageBar } from "./claude-usage-glance";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";

// The agent manager's sidebar foot: the Claude account new agents launch on,
// with its weekly quota at a glance (the limit worth choosing an account by).
// Click it — or Manage accounts in the health report's Claude Code row — for
// the menu (`ClaudeAccountMenu`): the session and week meters, every account,
// and the switches. The trigger's week bar ticks where an even pace would be.

const chevronIcon = symbol("expand-more");

/** The active account's week, in the trigger: a bar and its percent, or why not. */
function WeekGlance({
  account,
  usage,
  now,
}: {
  account: AccountView;
  usage: ClaudeUsageRead;
  now: number;
}) {
  const fmt = useDateFormatter();
  if (account.metered)
    return <AccountSpendGlance accountId={account.id} now={now} />;
  const reading = usage.byAccount[account.id];
  const reached = limitReached(reading, now);
  if (reached)
    return (
      <Text variant="caption" tone="destructive">
        {USAGE_WINDOWS[reached.id].label} limit ·{" "}
        {formatResets(fmt, reached.id, reached.resetsAt, now)}
      </Text>
    );
  if (!reading?.week)
    return (
      <Text variant="caption" tone="faint">
        No usage reading yet
      </Text>
    );
  const view = viewUsageWindow(reading.week, now);
  const used = view.kind === "current" ? view.utilization : 0;
  return (
    <Line className="gap-sm">
      <Fill>
        <UsageBar
          fraction={used}
          level={view.kind === "current" ? view.level : "ok"}
          label="Week usage"
          size="thin"
          {...(view.kind === "current"
            ? {
                marker: windowElapsed("week", view.resetsAt, now),
                markerLabel: PACE_LABEL,
              }
            : {})}
        />
      </Fill>
      <Rigid>
        <Text
          variant="caption"
          tone="muted"
          className={cn(
            "tabular-nums",
            view.kind === "current" && LEVEL_CLASS[view.level],
          )}
        >
          {Math.round(used * 100)}%
        </Text>
      </Rigid>
    </Line>
  );
}

/**
 * The active account's week in the icon rail, where there is no width for the
 * trigger's bar: the same reading as a ring over the avatar. A reached limit
 * paints it destructive and names the limit — the week's own fill stays its
 * reading, so a reached SESSION never draws the week as used up. Nothing for a
 * metered account (its spend is a sum, not a fraction of a limit) or before a
 * reading — the menu says why.
 */
function WeekRing({
  account,
  usage,
  now,
}: {
  account: AccountView;
  usage: ClaudeUsageRead;
  now: number;
}) {
  if (account.metered) return null;
  const reading = usage.byAccount[account.id];
  if (!reading?.week) return null;
  const reached = limitReached(reading, now);
  const view = viewUsageWindow(reading.week, now);
  const used = view.kind === "current" ? view.utilization : 0;
  const week = `Week ${Math.round(Math.min(1, used) * 100)}% used`;
  const label = reached
    ? `${USAGE_WINDOWS[reached.id].label} limit reached · ${week}`
    : week;
  return (
    <SidebarMenuItem className="hidden rail:block">
      {/* The rail glyph's box (a rail row is `size-8`), so the ring sits on
          the glyph column above the avatar. */}
      <Center className="size-8">
        <RingMeter
          value={used}
          label="Week usage"
          tone={
            reached
              ? "destructive"
              : USAGE_TONE[view.kind === "current" ? view.level : "ok"]
          }
          valueText={label}
          title={`${account.name}: ${label}`}
          className="size-sidebar-icon"
        />
      </Center>
    </SidebarMenuItem>
  );
}

/**
 * The foot, in the full sidebar and in the icon rail alike (`rail: "self"`,
 * app-shell "The icon rail"): ONE trigger and ONE menu, so Manage accounts in
 * the health report opens the one menu whichever form shows. In the rail the
 * trigger is the account's avatar alone (its name, week bar and chevron
 * `rail:hidden`), with the week as a ring above it ({@link WeekRing}).
 */
export function ClaudeAccountFoot() {
  const result = useClaudeCodeRowInputs();
  const [opened, setOpened] = useState(false);
  // Manage accounts in the health report asks the focused surface's foot.
  const requested = useAccountMenuRequested();
  const focused = useSurfaceFocused();
  const open = opened || (requested && focused);
  const onOpenChange = (next: boolean) => {
    setOpened(next);
    settleAccountMenuRequest();
  };
  // A minute's tick: "resets in" counts down, a passed reset shows as one.
  const now = useNow(60_000);
  switch (result.status) {
    case "loading":
      // The trigger's own box (a `lg` sidebar row, h-12) in the same menu
      // structure, so the foot holds its final height while its reads land —
      // a skeleton list there was taller, and the sidebar list above it moved
      // when the account replaced it.
      return (
        <SidebarMenu>
          <SidebarMenuItem>
            <Loading variant="block" className="h-12 w-full rail:size-8" />
          </SidebarMenuItem>
        </SidebarMenu>
      );
    case "error":
      // In the icon rail, the error's icon form: the block has no room there.
      return (
        <>
          <div className="contents rail:hidden">
            <ResourceErrorInline
              variant="block"
              subject="the Claude account"
              error={result.error}
              refetch={result.refetch}
            />
          </div>
          <div className="hidden rail:contents">
            <ResourceErrorInline
              variant="icon"
              subject="the Claude account"
              error={result.error}
              refetch={result.refetch}
            />
          </div>
        </>
      );
    // Not readable on this host (no computer behind it): no account to show.
    case "unavailable":
      return null;
    case "ready":
      break;
  }
  const { accounts, usage, claude, stopped } = result.data;
  const views = accountViews(accounts, claude);
  const active = activeAccountView(accounts, views);
  return (
    // The account surfaces draw people as solid discs, so the accounts side
    // by side tell apart at a glance.
    <AvatarPresentationProvider value="solid-badge">
      <SidebarMenu>
        <WeekRing account={active} usage={usage} now={now} />
        <SidebarMenuItem>
          <ControlPanelPopover
            open={open}
            onOpenChange={onOpenChange}
            side="top"
            align="start"
            label="Claude account"
            trigger={
              // The mock's `.ac-trigger`: 6px block padding and 10px between
              // the avatar, the name and the chevron — this trigger's own
              // spacing, over the sidebar row's.
              <SidebarMenuButton
                size="lg"
                aria-label="Claude account"
                className="gap-smd py-xsm"
              >
                {/* In the rail the row is a bare glyph box (`size-8`, no
                    padding): the avatar alone, centred in it. */}
                <Center className={cn(rigidClass(), "rail:size-8")}>
                  <ControlSizeProvider size="sm">
                    <Avatar
                      fallbackGlyph={active.name}
                      fallbackKey={active.id}
                    />
                  </ControlSizeProvider>
                </Center>
                <Fill className="rail:hidden">
                  <Stack gap="xs">
                    <Text variant="label" tone="strong">
                      {active.name}
                    </Text>
                    <WeekGlance account={active} usage={usage} now={now} />
                  </Stack>
                </Fill>
                <Icon
                  icon={chevronIcon}
                  className={cn(
                    "text-faint-foreground transition-transform rail:hidden",
                    open && "rotate-180",
                  )}
                />
              </SidebarMenuButton>
            }
          >
            <ClaudeAccountMenu
              accounts={accounts}
              usage={usage}
              claude={claude}
              stopped={stopped}
              now={now}
            />
          </ControlPanelPopover>
        </SidebarMenuItem>
      </SidebarMenu>
    </AvatarPresentationProvider>
  );
}
