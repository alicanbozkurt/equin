import type { BadgeVariant } from "@plugins/primitives/plugins/css/plugins/badge/web";
import type { DecisionRow } from "../../core";

/** How a decision's state reads: its pill's words and colour. */
export interface DecisionPresentation {
  label: string;
  variant: BadgeVariant;
}

/**
 * The pill a decision wears, from its derived tab and its state: one the user
 * answered reads "Answered" whatever the state (the ball is with the agent
 * until it closes it or hands it back), an `other` its own state label.
 */
export function decisionPresentation(
  d: Pick<DecisionRow, "state" | "stateLabel" | "tab">,
): DecisionPresentation {
  if (d.tab === "answered" && d.state !== "other")
    return { label: "Answered", variant: "muted" };
  return statePresentation(d);
}

/** The pill a state wears alone — a past version's, whose tab is not known. */
export function statePresentation(
  d: Pick<DecisionRow, "state" | "stateLabel">,
): DecisionPresentation {
  switch (d.state) {
    case "decision":
      return { label: "Decision needed", variant: "attention" };
    case "action":
      return { label: "Action needed", variant: "attention" };
    case "fyi":
      return { label: "FYI", variant: "neutral" };
    case "other":
      return { label: d.stateLabel ?? "Other", variant: "muted" };
    case "closed":
      return { label: "Closed", variant: "faint" };
  }
}
