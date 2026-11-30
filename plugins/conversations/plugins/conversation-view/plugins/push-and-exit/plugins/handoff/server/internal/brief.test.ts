import { describe, expect, test } from "bun:test";
import { inPlaceBrief } from "./brief";

describe("inPlaceBrief", () => {
  test("the task's prompt, then the note naming the previous conversation", () => {
    const brief = inPlaceBrief(
      "Rebuild mail.",
      "conv-1",
      "  Watch the worker.  ",
    );
    expect(
      brief.startsWith(
        "Rebuild mail.\n\n## Handoff from the previous conversation",
      ),
    ).toBe(true);
    expect(brief).toContain("(conv-1)");
    expect(brief.endsWith("Its note to you:\n\nWatch the worker.")).toBe(true);
  });

  test("a task with no prompt: the note alone", () => {
    expect(inPlaceBrief(null, "conv-1", "x").startsWith("## Handoff")).toBe(
      true,
    );
    expect(inPlaceBrief("  ", "conv-1", "x").startsWith("## Handoff")).toBe(
      true,
    );
  });
});
