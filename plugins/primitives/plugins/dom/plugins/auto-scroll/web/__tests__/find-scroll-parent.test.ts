import { afterEach, describe, expect, it } from "vitest";

import { STYLESHEET_PENDING_CLASS } from "@plugins/primitives/plugins/dom/plugins/page-styles/core";
import {
  findScrollParent,
  ScrollParentUnknownError,
} from "../internal/find-scroll-parent";

const html = document.documentElement;
afterEach(() => html.classList.remove(STYLESHEET_PENDING_CLASS));

describe("findScrollParent", () => {
  it("finds the styled scroller", () => {
    const outer = document.createElement("div");
    outer.style.overflowY = "auto";
    const el = document.createElement("div");
    outer.append(el);
    document.body.append(outer);
    expect(findScrollParent(el)).toBe(outer);
    outer.remove();
  });

  it("throws instead of answering the document before the page's stylesheet applies", () => {
    const el = document.createElement("div");
    document.body.append(el);
    expect(findScrollParent(el)).toBe(
      document.scrollingElement ?? document.documentElement,
    );
    html.classList.add(STYLESHEET_PENDING_CLASS);
    expect(() => findScrollParent(el)).toThrow(ScrollParentUnknownError);
    el.remove();
  });
});
