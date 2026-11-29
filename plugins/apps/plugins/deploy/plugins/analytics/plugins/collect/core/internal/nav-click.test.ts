import { describe, expect, test } from "bun:test";
import { EventBodySchema, MAX_EVENT_PROP_VALUE_LENGTH } from "./collect-body";
import {
  NAV_CLICK_EVENT,
  NAV_CLICK_WINDOW_MS,
  navClickProps,
} from "./nav-click";

const cause = { page: "/about", link: "header", at: 10_000 };

describe("navClickProps", () => {
  test("a path change soon after a click on the page left records where it led", () => {
    expect(
      navClickProps({
        cause,
        from: "/about",
        to: "/about/vision",
        now: 10_300,
      }),
    ).toEqual({ to: "/about/vision", page: "/about", link: "header" });
  });

  test("no click, a click on another page, or one past the window, records nothing", () => {
    const base = { from: "/about", to: "/about/vision" };
    expect(navClickProps({ ...base, cause: null, now: 10_000 })).toBeNull();
    expect(
      navClickProps({ ...base, cause: { ...cause, page: "/x" }, now: 10_000 }),
    ).toBeNull();
    expect(
      navClickProps({ ...base, cause, now: 10_000 + NAV_CLICK_WINDOW_MS + 1 }),
    ).toBeNull();
  });

  test("its props are cut to the collector's bound, and the event parses", () => {
    const long = `/about/demo/at/${"x".repeat(300)}`;
    const props = navClickProps({
      cause,
      from: "/about",
      to: long,
      now: 10_000,
    })!;
    expect(props.to).toHaveLength(MAX_EVENT_PROP_VALUE_LENGTH);
    expect(
      EventBodySchema.safeParse({
        kind: "event",
        host: "equin.ai",
        path: "/about",
        name: NAV_CLICK_EVENT,
        props,
      }).success,
    ).toBe(true);
  });
});
