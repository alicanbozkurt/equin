import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { APP_STYLESHEET_PATH } from "../../core/app-stylesheet";
import {
  MOBILE_VIEW_ATTRIBUTE,
  PHONE_QUERY,
  TOUCH_MODE_ATTRIBUTE,
  TOUCH_QUERY,
} from "@plugins/primitives/plugins/dom/plugins/input-mode/core";

// ui-kit's app.css spells the two queries again in its `touch:` / `phone:`
// variants (CSS cannot import them): this keeps the two equal.

const css = readFileSync(join(process.cwd(), APP_STYLESHEET_PATH), "utf8");

/** The body of `@custom-variant <name> { … }`, braces balanced. */
function variantBody(name: string): string {
  const start = css.indexOf(`@custom-variant ${name} {`);
  expect(start).toBeGreaterThanOrEqual(0);
  let depth = 0;
  for (let i = css.indexOf("{", start); i < css.length; i++) {
    if (css[i] === "{") depth++;
    if (css[i] === "}" && --depth === 0) return css.slice(start, i + 1);
  }
  throw new Error(`unbalanced @custom-variant ${name}`);
}

describe("app.css input-mode variants", () => {
  it("touch: is TOUCH_QUERY, overridden by the Touch mode attribute", () => {
    const body = variantBody("touch");
    expect(body).toContain(`@media ${TOUCH_QUERY}`);
    expect(body).toContain(`[${TOUCH_MODE_ATTRIBUTE}="off"]`);
    expect(body).toContain(`[${TOUCH_MODE_ATTRIBUTE}="on"]`);
  });

  it("phone: is PHONE_QUERY, or Mobile view on", () => {
    const body = variantBody("phone");
    expect(body).toContain(`@media ${PHONE_QUERY}`);
    expect(body).toContain(`[${MOBILE_VIEW_ATTRIBUTE}="on"]`);
  });
});
