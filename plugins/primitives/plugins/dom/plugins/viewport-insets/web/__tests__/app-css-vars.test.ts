import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_STYLESHEET_PATH } from "@plugins/primitives/plugins/css/plugins/ui-kit/core";
import {
  VIEWPORT_INSET_VARS,
  VIEWPORT_INSETS_CLASS,
} from "../../core/viewport-insets";

// ui-kit's app.css declares the inset variables (CSS cannot import them) and
// pads / sizes #root with them: this keeps the two in step.

const css = readFileSync(join(process.cwd(), APP_STYLESHEET_PATH), "utf8");

describe("app.css viewport insets", () => {
  it.each(VIEWPORT_INSET_VARS)("declares %s", (name) => {
    expect(css).toContain(`${name}:`);
  });

  it("the keyboard-dependent variables do not inherit, and are read on #root and the class", () => {
    for (const name of ["--keyboard-inset", "--inset-bottom", "--dock-bottom"])
      expect(css).toMatch(
        new RegExp(`@property ${name} \\{[^}]*inherits: false`),
      );
    expect(css).toContain(`#root, .${VIEWPORT_INSETS_CLASS} {`);
  });

  it("a viewport-fixed frame is placed as #root is padded", () => {
    expect(css).toContain(
      "inset: var(--safe-top) var(--safe-right) var(--keyboard-inset) var(--safe-left);",
    );
  });

  it("the frame pads the safe areas and ends at the keyboard", () => {
    expect(css).toContain("height: calc(100% - var(--keyboard-inset));");
    expect(css).toContain(
      "padding: var(--safe-top) var(--safe-right) 0 var(--safe-left);",
    );
  });
});
