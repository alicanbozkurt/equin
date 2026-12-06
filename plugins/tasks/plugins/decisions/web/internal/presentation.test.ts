import { describe, expect, test } from "bun:test";
import { decisionPresentation } from "./presentation";

describe("decisionPresentation", () => {
  test("each open state reads its own pill", () => {
    const of = (state: "decision" | "action" | "fyi") =>
      decisionPresentation({ state, stateLabel: null, tab: "needs" });
    expect(of("decision").label).toBe("Decision needed");
    expect(of("action").label).toBe("Action needed");
    expect(of("fyi").label).toBe("FYI");
  });

  test("an other decision reads its own state label, in Answered too", () => {
    expect(
      decisionPresentation({
        state: "other",
        stateLabel: "Watching",
        tab: "answered",
      }).label,
    ).toBe("Watching");
  });

  test("a decision the user answered reads Answered, until closed", () => {
    expect(
      decisionPresentation({
        state: "decision",
        stateLabel: null,
        tab: "answered",
      }).label,
    ).toBe("Answered");
    expect(
      decisionPresentation({
        state: "closed",
        stateLabel: null,
        tab: "closed",
      }).label,
    ).toBe("Closed");
  });
});
