import type { ReactNode } from "react";
import {
  RUN_OUTCOME_OPTIONS_META,
  RUN_OUTCOMES,
  type RunOutcome,
} from "@plugins/runs/plugins/run-outcome/core";
import {
  Badge,
  type BadgeVariant,
} from "@plugins/primitives/plugins/css/plugins/badge/web";
import { StatusDot } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import type { StatusTone } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { Inline } from "@plugins/primitives/plugins/css/plugins/inline/web";

type RunOutcomeMeta = {
  label: string;
  /** What the outcome means; the dot and the badge colour derive from it. */
  tone: StatusTone;
  badgeVariant: BadgeVariant;
};

/**
 * Run-outcome display metadata — the shape `BUILD_STATUS_META` established, for
 * the vocabulary every kind shares. The label and the tone are the
 * vocabulary's own (`RUN_OUTCOME_OPTIONS_META`, core — its `variant` is the
 * tone).
 */
export const RUN_OUTCOME_META: Record<RunOutcome, RunOutcomeMeta> =
  Object.fromEntries(
    RUN_OUTCOMES.map((o) => [
      o,
      {
        label: RUN_OUTCOME_OPTIONS_META[o].label,
        tone: RUN_OUTCOME_OPTIONS_META[o].variant,
        badgeVariant: RUN_OUTCOME_OPTIONS_META[o].variant,
      },
    ]),
  ) as Record<RunOutcome, RunOutcomeMeta>;

/**
 * The filter / group-by option list. Derived from the vocabulary rather than
 * hand-written, and derived from the *vocabulary* rather than from loaded rows:
 * the rows are a server-paginated window, so deriving would offer only the
 * outcomes that happen to be on screen.
 */
export const RUN_OUTCOME_OPTIONS: { value: RunOutcome; label: string }[] =
  RUN_OUTCOMES.map((value) => ({
    value,
    label: RUN_OUTCOME_META[value].label,
  }));

/** The outcome as a dot alone, for a row that carries its own label. */
export function RunOutcomeDot({ outcome }: { outcome: RunOutcome }): ReactNode {
  return (
    <StatusDot
      tone={RUN_OUTCOME_META[outcome].tone}
      moving={outcome === "running"}
    />
  );
}

/** Dot + label, for a list row or a table cell. */
export function RunOutcomeChip({
  outcome,
}: {
  outcome: RunOutcome;
}): ReactNode {
  return (
    <Inline gap="xs">
      <RunOutcomeDot outcome={outcome} />
      {RUN_OUTCOME_META[outcome].label}
    </Inline>
  );
}

/** The full coloured badge, for a detail surface or an emphasised row. */
export function RunOutcomeBadge({
  outcome,
}: {
  outcome: RunOutcome;
}): ReactNode {
  const meta = RUN_OUTCOME_META[outcome];
  return (
    <Badge
      variant={meta.badgeVariant}
      icon={<RunOutcomeDot outcome={outcome} />}
    >
      {meta.label}
    </Badge>
  );
}
