/**
 * Which tab of the inbox a decision sits in, derived once on the server
 * (`server/internal/facts.ts`' `decisionTabSql`) from its state and its
 * thread, and read by every surface:
 *
 * - `closed` → **Closed**;
 * - an answer of the user's (a pick or a note) since the agent last handed it
 *   back, or `state = other` → **Answered** (the ball is with the agent: it
 *   stays here until the agent hands it back with
 *   `update_decision({ handBack: true })` or closes it);
 * - `fyi` → **FYI**;
 * - otherwise → **Needs you**.
 *
 * Ordered: a window sorted by it reads Needs you first.
 */
export const DECISION_TABS = ["needs", "answered", "fyi", "closed"] as const;
export type DecisionTab = (typeof DECISION_TABS)[number];

/** Each tab's label, as the `tab` field's options. */
export const DECISION_TAB_OPTIONS = {
  needs: { label: "Needs you", variant: "primary" },
  answered: { label: "Answered" },
  fyi: { label: "FYI" },
  closed: { label: "Closed" },
} as const;
