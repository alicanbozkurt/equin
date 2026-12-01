import { describe, expect, test } from "bun:test";
import { serializeUiContext } from "@plugins/primitives/plugins/ui-context/core";
import { synthesiseTitleFallback } from "./title-fallback";

const PICK = serializeUiContext(
  {
    url: "http://equin.localhost:8700/agents",
    element: "button — Workspace",
    selector: "div>button",
  },
  "picked",
);

describe("synthesiseTitleFallback", () => {
  test("titles with the first line", () => {
    expect(synthesiseTitleFallback("Fix the bar\nIt is too tall")).toBe(
      "Fix the bar",
    );
  });

  test("clips a long line to 80 characters", () => {
    const title = synthesiseTitleFallback("a".repeat(100));
    expect(title).toHaveLength(78);
    expect(title.endsWith("…")).toBe(true);
  });

  test("reads a picked element as its label, never its markup", () => {
    expect(synthesiseTitleFallback(`${PICK} What is this button for?`)).toBe(
      "Workspace What is this button for?",
    );
  });

  test("sets the label off from words that touch the tag", () => {
    expect(synthesiseTitleFallback(`${PICK}What is this for?`)).toBe(
      "Workspace What is this for?",
    );
  });

  test("keeps a tag the parser refuses as typed", () => {
    const broken = '<ui-context selector="x"><hint>h</hint></ui-context>';
    expect(synthesiseTitleFallback(`${broken} hi`)).toBe(`${broken} hi`);
  });
});
