import { describe, expect, test } from "bun:test";
import { padderCount, paddersWithoutReset } from "./padders";

const RESET = "--part-out-fill: 0px; --part-out-edge: 0px;";

describe("paddersWithoutReset", () => {
  test("an inline padder that resets passes", () => {
    const css = `@utility px-md { padding-left: 1rem; padding-right: 1rem; ${RESET} }`;
    expect(paddersWithoutReset(css)).toEqual([]);
    expect(padderCount(css)).toBe(1);
  });

  test("an inline padder without the reset is named", () => {
    expect(
      paddersWithoutReset(
        `@utility p-card { padding: var(--pad-card); }\n@utility pl-x { padding-inline-start: 2px; }`,
      ),
    ).toEqual(["p-card", "pl-x"]);
  });

  test("half a reset is not a reset", () => {
    expect(
      paddersWithoutReset(
        `@utility px-md { padding-inline: 1rem; --part-out-fill: 0px; }`,
      ),
    ).toEqual(["px-md"]);
  });

  test("block-only padding and a comment about padding are not padders", () => {
    const css = `@utility py-md { padding-block: 1rem; padding-top: 1px; }\n@utility note { /* the padding: here is prose */ color: red; }`;
    expect(paddersWithoutReset(css)).toEqual([]);
    expect(padderCount(css)).toBe(0);
  });

  test("a padder that pads zero need not reset", () => {
    const css = `@utility px-none { padding-left: 0; padding-right: 0; }\n@utility p-none { padding: 0; }`;
    expect(paddersWithoutReset(css)).toEqual([]);
    expect(padderCount(css)).toBe(0);
  });

  test("the reset must sit in the block that pads", () => {
    expect(
      paddersWithoutReset(
        `@utility odd {\n  padding-inline: 1rem;\n  &:hover { ${RESET} }\n}`,
      ),
    ).toEqual(["odd"]);
    expect(
      paddersWithoutReset(
        `@utility fine {\n  color: red;\n  &[data-x] { padding-inline-start: 1rem; ${RESET} }\n}`,
      ),
    ).toEqual([]);
  });

  test("a padding in a nested rule belongs to its utility", () => {
    expect(
      paddersWithoutReset(
        `@utility cp-group {\n  &[data-inline] {\n    padding-inline-start: 1rem;\n  }\n}\n@utility after { color: red; }`,
      ),
    ).toEqual(["cp-group"]);
  });
});
