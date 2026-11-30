import {
  BUILD_STATUS_OPTIONS_META,
  buildStatusOf,
  killedSignalName,
  type BuildRunOutcome,
  type BuildStatus,
} from "@plugins/build/plugins/build-status/core";
import {
  Badge,
  type BadgeVariant,
} from "@plugins/primitives/plugins/css/plugins/badge/web";
import { StatusDot } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { Inline } from "@plugins/primitives/plugins/css/plugins/inline/web";

type BuildStatusMeta = {
  label: string;
  /** What the status means; the dot and the badge colour derive from it. */
  tone: StatusTone;
  badgeVariant: BadgeVariant;
};

/**
 * Build-run status display metadata: the label and the tone are core's
 * (`BUILD_STATUS_OPTIONS_META`, which the build arm's field declares its
 * options with — its `variant` is the tone).
 *
 * Declaration order is the order the filter dropdown offers
 * (`BUILD_STATUS_OPTIONS` is derived from it, never hand-written).
 */
export const BUILD_STATUS_META: Record<BuildStatus, BuildStatusMeta> =
  Object.fromEntries(
    (
      Object.entries(BUILD_STATUS_OPTIONS_META) as [
        BuildStatus,
        (typeof BUILD_STATUS_OPTIONS_META)[BuildStatus],
      ][]
    ).map(([status, o]) => [
      status,
      {
        label: o.label,
        tone: o.variant,
        badgeVariant: o.variant,
      },
    ]),
  ) as Record<BuildStatus, BuildStatusMeta>;

/** A running build's dot is moving (the working glyph). */
function BuildDot({ status }: { status: BuildStatus }) {
  return (
    <StatusDot
      tone={BUILD_STATUS_META[status].tone}
      moving={status === "running"}
    />
  );
}

export const BUILD_STATUS_OPTIONS: { value: BuildStatus; label: string }[] = (
  Object.entries(BUILD_STATUS_META) as [BuildStatus, { label: string }][]
).map(([value, meta]) => ({ value, label: meta.label }));

/**
 * The one fact that separates runs sharing a status, appended to the label: the
 * exit code for a failure, the signal for an external kill. Total — a status
 * with nothing to add renders as its bare label, never as an empty badge.
 */
function buildStatusText(run: BuildRunOutcome, status: BuildStatus): string {
  const { label } = BUILD_STATUS_META[status];
  if (run.exitCode === null) return label;
  if (status === "failed") return `${label} (exit ${run.exitCode})`;
  if (status === "killed")
    return `${label} (${killedSignalName(run.exitCode)})`;
  return label;
}

/** The run's status as a dot alone, for list rows that carry their own label. */
export function BuildStatusDot({ run }: { run: BuildRunOutcome }) {
  return <BuildDot status={buildStatusOf(run)} />;
}

/** Dot + label, for a row or a table cell. */
export function BuildStatusChip({ run }: { run: BuildRunOutcome }) {
  const status = buildStatusOf(run);
  return (
    <Inline gap="xs">
      <BuildDot status={status} />
      {BUILD_STATUS_META[status].label}
    </Inline>
  );
}

/** The full badge for a detail surface: colour, label, and the run's own detail. */
export function BuildStatusBadge({ run }: { run: BuildRunOutcome }) {
  const status = buildStatusOf(run);
  const meta = BUILD_STATUS_META[status];
  return (
    <Badge variant={meta.badgeVariant} icon={<BuildDot status={status} />}>
      {buildStatusText(run, status)}
    </Badge>
  );
}
