import type { ComponentType, ReactNode } from "react";
import {
  Stack,
  Inset,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { StatusDot } from "@plugins/primitives/plugins/css/plugins/status-dot/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import type { EmailFlow as Flow, EmailFlowStep, EmailHopId } from "../../core";

const personIcon = symbol("person");

/** A step's dot tone: its level; unread is a hollow grey ring, never green. */
function StepDot({ step }: { step: EmailFlowStep }) {
  const s = step.status;
  switch (s.level) {
    case "ok":
      return <StatusDot tone="success" />;
    case "info":
      return (
        <StatusDot
          tone={s.transitioning === true ? "live" : "neutral"}
          className={cn(s.transitioning === true && "animate-pulse")}
        />
      );
    case "attention":
      return <StatusDot tone="attention" />;
    case "critical":
      return <StatusDot tone="failed" />;
    case "pending":
      return <StatusDot tone="faint" hollow className="animate-pulse" />;
    case "unknown":
    case "absent":
      return <StatusDot tone="faint" hollow />;
  }
}

/** A rail segment: green once every step up to the one below it is ok. */
function Segment({
  passed,
  fill,
  hidden,
}: {
  passed: boolean;
  fill?: boolean;
  hidden?: boolean;
}) {
  const paint = hidden
    ? "bg-transparent"
    : passed
      ? "bg-success/40"
      : "bg-border";
  // The segment below a node takes the rest of the step's height (it is the
  // growing cell of the rail column); the one above is a fixed stub.
  return fill ? (
    <Fill axis="y" className={cn("w-0.5 min-h-1", paint)} />
  ) : (
    <div className={cn("w-0.5 h-1", paint)} />
  );
}

/** The callout box the focus step's diagnosis sits in, tinted by its level. */
function CalloutBox({
  level,
  children,
}: {
  level: "attention" | "critical";
  children: ReactNode;
}) {
  return (
    <Inset
      pad="sm"
      className={cn(
        "rounded-lg",
        level === "critical" ? "bg-destructive/8" : "bg-warning/10",
      )}
    >
      {children}
    </Inset>
  );
}

function Step({
  step,
  first,
  last,
  nextPassed,
  Callout,
}: {
  step: EmailFlowStep;
  first: boolean;
  last: boolean;
  nextPassed: boolean;
  Callout: ComponentType | undefined;
}) {
  const s = step.status;
  const note =
    "note" in s && s.note !== undefined
      ? s.note
      : s.level === "pending"
        ? "Checking…"
        : "";
  const role = "role" in s ? s.role : undefined;
  const unread = s.level === "unknown" || s.level === "pending";
  return (
    <Stack direction="row" gap="sm" align="stretch">
      {/* The rail: a line through every node, green as far as the mail got. */}
      <Stack gap="none" align="center" className="w-3">
        <Segment passed={step.passed} hidden={first} />
        <StepDot step={step} />
        <Segment passed={nextPassed} fill hidden={last} />
      </Stack>
      <Fill>
        <Inset b="sm">
          <Stack gap="2xs">
            <Stack direction="row" gap="xs" align="baseline" wrap>
              <Text
                variant="caption"
                tone={unread ? "faint" : "strong"}
                className={cn(step.focus && "font-semibold")}
              >
                {step.name}
              </Text>
              {role !== undefined ? (
                <Text variant="caption" tone="faint">
                  {role}
                </Text>
              ) : null}
            </Stack>
            {note !== "" ? (
              <Text variant="caption" tone={unread ? "faint" : "muted"}>
                {note}
              </Text>
            ) : null}
            {step.focus &&
            (s.level === "attention" || s.level === "critical") &&
            Callout !== undefined ? (
              <CalloutBox level={s.level}>
                <Callout />
              </CalloutBox>
            ) : null}
          </Stack>
        </Inset>
      </Fill>
    </Stack>
  );
}

/**
 * The Email row's detail, drawn from its parts: the leads above the path,
 * every step on its rail (the focus step carrying its owner's callout), then
 * who the state affects. Pure — the live detail and the exhibits draw it.
 */
export function EmailFlowView({
  flow,
  callouts,
  leads,
}: {
  flow: Flow;
  callouts: ReadonlyMap<EmailHopId, ComponentType>;
  leads: readonly ReactNode[];
}) {
  const steps = flow.steps;
  return (
    <Stack gap="xs">
      {leads}
      <Stack gap="none">
        {steps.map((step, i) => (
          <Step
            key={step.hop}
            step={step}
            first={i === 0}
            last={i === steps.length - 1}
            nextPassed={steps[i + 1]?.passed ?? false}
            Callout={callouts.get(step.hop)}
          />
        ))}
      </Stack>
      {flow.impacts.map((impact) => (
        <Stack key={impact} direction="row" gap="xs" align="center">
          <Icon icon={personIcon} />
          <Text variant="caption" tone="subtle">
            {impact}
          </Text>
        </Stack>
      ))}
    </Stack>
  );
}
