import { Icon } from "@plugins/ui/plugins/icons/web";
import type { ClassName } from "@plugins/primitives/plugins/css/plugins/ui-kit/core";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";

import {
  TASK_STATUS_OPTIONS,
  type TaskStatus,
} from "@plugins/tasks/plugins/tasks-core/core";
import {
  Badge,
  type BadgeVariant,
} from "@plugins/primitives/plugins/css/plugins/badge/web";
import {
  StatusDot,
  STATUS_TONE_TEXT,
} from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { Inline } from "@plugins/primitives/plugins/css/plugins/inline/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import type { IconRef } from "@plugins/ui/plugins/icons/core";

/**
 * States that warrant a colored filled badge (they need the user's attention).
 * Everything else is a neutral at-rest signal rendered as a quiet StatusDot +
 * muted label. Single source of truth so call sites never re-derive this.
 */
const ATTENTION_STATUSES = new Set<TaskStatus>(["need_action", "held"]);

/** What each task status means, as a status tone (`status-dot`'s vocabulary). */
const STATUS_TONE: Record<TaskStatus, StatusTone> = {
  new: "faint",
  in_progress: "live",
  need_action: "attention",
  attempted: "neutral",
  done: "success",
  held: "attention",
  dropped: "faint",
  blocked: "neutral",
  // Same blocked task, with an agent running on it: live, so the running
  // attempt is visible at a glance rather than reading as a plain `Blocked`
  // row nothing is happening on.
  in_progress_blocked: "live",
};

export const STATUS_META: Record<
  TaskStatus,
  {
    icon: IconRef;
    label: string;
    /** What the status means; every colour (icon, dot, badge) derives from it. */
    tone: StatusTone;
    iconClassName: ClassName;
    badgeVariant: BadgeVariant;
    badgeClassName: ClassName | undefined;
  }
> = Object.fromEntries(
  (Object.keys(STATUS_TONE) as TaskStatus[]).map((status) => {
    const tone = STATUS_TONE[status];
    return [
      status,
      {
        icon: TASK_STATUS_OPTIONS[status].icon,
        label: TASK_STATUS_OPTIONS[status].label,
        tone,
        iconClassName: cn(STATUS_TONE_TEXT[tone]),
        // Colour on a badge is reserved for what needs the user; the rest
        // recede to a muted chip.
        badgeVariant: ATTENTION_STATUSES.has(status) ? tone : "muted",
        badgeClassName:
          status === "dropped"
            ? cn("text-muted-foreground/60 italic")
            : undefined,
      },
    ];
  }),
) as Record<TaskStatus, (typeof STATUS_META)[TaskStatus]>;

export function StatusIcon({ status }: { status: TaskStatus }) {
  const meta = STATUS_META[status];
  const icon = meta.icon;
  return (
    <Center
      as="span"
      title={meta.label}
      aria-label={meta.label}
      className={cn("size-5", rigidClass())}
    >
      <Icon icon={icon} className={cn("size-4", meta.iconClassName)} />
    </Center>
  );
}

export function StatusBadge({ status }: { status: TaskStatus }) {
  const meta = STATUS_META[status];
  return (
    <Badge variant={meta.badgeVariant} className={meta.badgeClassName}>
      {meta.label}
    </Badge>
  );
}

/**
 * Status as a read-signal with proper emphasis tiers: a colored filled badge
 * only for attention states (need_action / held); every neutral state recedes
 * to a quiet StatusDot + muted label. Color is reserved for what needs action.
 */
export function StatusSignal({ status }: { status: TaskStatus }) {
  const meta = STATUS_META[status];
  if (ATTENTION_STATUSES.has(status)) {
    return <StatusBadge status={status} />;
  }
  return (
    <Inline gap="xs">
      <StatusDot tone={meta.tone} />
      <Text variant="caption" tone="muted">
        {meta.label}
      </Text>
    </Inline>
  );
}
