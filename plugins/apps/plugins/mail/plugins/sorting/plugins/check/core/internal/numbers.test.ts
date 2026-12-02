import { describe, expect, test } from "bun:test";
import { checkNumbers, meets, numbersText, type CheckedSort } from "./numbers";

const row = (o: Partial<CheckedSort>): CheckedSort => ({
  sortBundle: "updates",
  sortNeeds: false,
  sortBy: "model",
  hasFact: false,
  bundle: "updates",
  needs: false,
  factOk: null,
  ...o,
});

describe("checkNumbers", () => {
  test("needs-you recall counts the mail that needs the user and was not hidden", () => {
    const n = checkNumbers([
      row({ needs: true, sortNeeds: true }),
      row({ needs: true, sortNeeds: false }), // hidden in a bundle
      row({ needs: false, sortNeeds: true }), // shown, needs nothing
      row({}),
    ]);
    expect(n.needsRecall).toEqual({ n: 1, of: 2 });
    expect(n.needsPrecision).toEqual({ n: 1, of: 2 });
    expect(meets(n.needsRecall, "needsRecall")).toBe(false);
  });

  test("a Direct sort is not hidden: it counts toward recall, not precision", () => {
    const n = checkNumbers([
      row({ needs: true, sortNeeds: false, sortBundle: "direct" }),
      row({ needs: true, sortNeeds: false }), // hidden in a bundle
    ]);
    expect(n.needsRecall).toEqual({ n: 1, of: 2 });
    expect(n.needsPrecision).toEqual({ n: 0, of: 0 });
  });

  test("bundle accuracy, per bundle precision and recall", () => {
    const n = checkNumbers([
      row({ sortBundle: "code", bundle: "code" }),
      row({ sortBundle: "code", bundle: "updates" }),
      row({ sortBundle: "updates", bundle: "updates" }),
    ]);
    expect(n.bundleAccuracy).toEqual({ n: 2, of: 3 });
    const code = n.perBundle.find((b) => b.bundle === "code")!;
    expect(code.precision).toEqual({ n: 1, of: 2 });
    expect(code.recall).toEqual({ n: 1, of: 1 });
    const updates = n.perBundle.find((b) => b.bundle === "updates")!;
    expect(updates.recall).toEqual({ n: 1, of: 2 });
  });

  test("facts count only the judged ones; nothing counted is unknown, not 0 or 100%", () => {
    const n = checkNumbers([
      row({ hasFact: true, factOk: true }),
      row({ hasFact: true, factOk: false }),
      row({}),
    ]);
    expect(n.factExact).toEqual({ n: 1, of: 2 });
    expect(meets(checkNumbers([]).factExact, "factExact")).toBeNull();
  });

  test("split by decider", () => {
    const n = checkNumbers([
      row({ sortBy: "rule", sortBundle: "code", bundle: "social" }),
      row({ sortBy: "memo", sortNeeds: true, needs: false }),
    ]);
    expect(n.perBy.map((b) => b.by)).toEqual(["rule", "memo"]);
    expect(n.perBy[0]!.bundleAccuracy).toEqual({ n: 0, of: 1 });
    expect(n.perBy[1]!.needsWrong).toBe(1);
    expect(numbersText(n)).toContain("bundle accuracy:");
  });
});
