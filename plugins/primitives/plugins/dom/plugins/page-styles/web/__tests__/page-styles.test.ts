import { afterEach, describe, expect, it, vi } from "vitest";

import { STYLESHEET_PENDING_CLASS } from "../../core";
import {
  pageStylesApplied,
  whenPageStylesApplied,
} from "../internal/page-styles";

const html = document.documentElement;
const settle = () => new Promise((r) => setTimeout(r, 0));

afterEach(() => html.classList.remove(STYLESHEET_PENDING_CLASS));

describe("page styles", () => {
  it("applies on a page without the pending class", () => {
    expect(pageStylesApplied()).toBe(true);
    const fn = vi.fn();
    whenPageStylesApplied(fn);
    expect(fn).toHaveBeenCalledTimes(1);
  });

  it("waits for the pending class to drop, then runs once", async () => {
    html.classList.add(STYLESHEET_PENDING_CLASS);
    expect(pageStylesApplied()).toBe(false);
    const fn = vi.fn();
    const cancelled = vi.fn();
    whenPageStylesApplied(fn);
    whenPageStylesApplied(cancelled)();
    html.classList.add("unrelated");
    await settle();
    expect(fn).not.toHaveBeenCalled();
    html.classList.remove(STYLESHEET_PENDING_CLASS, "unrelated");
    await settle();
    expect(fn).toHaveBeenCalledTimes(1);
    expect(cancelled).not.toHaveBeenCalled();
  });
});
