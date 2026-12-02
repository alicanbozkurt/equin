import { describe, expect, it } from "bun:test";
import {
  forcedTouchMode,
  MOUSE_QUERY,
  PHONE_QUERY,
  resolveTouch,
} from "./input-mode";

const desk = { mobileView: false };

describe("PHONE_QUERY", () => {
  it("is a narrow window on a device with no mouse, never a narrowed desktop", () => {
    expect(PHONE_QUERY).toBe(`(width < 768px) and (not (${MOUSE_QUERY}))`);
  });
});

describe("resolveTouch", () => {
  it("lets a forced mode win over the device", () => {
    expect(resolveTouch({ ...desk, mode: "on", deviceTouch: false })).toBe(
      true,
    );
    expect(
      resolveTouch({ mode: "off", deviceTouch: true, mobileView: true }),
    ).toBe(false);
  });
  it("on Auto, answers the device, or touch in Mobile view", () => {
    expect(resolveTouch({ ...desk, mode: "auto", deviceTouch: true })).toBe(
      true,
    );
    expect(
      resolveTouch({ mode: "auto", deviceTouch: false, mobileView: true }),
    ).toBe(true);
    expect(resolveTouch({ ...desk, mode: "auto", deviceTouch: false })).toBe(
      false,
    );
  });
});

describe("forcedTouchMode", () => {
  it("stamps only what CSS cannot see", () => {
    expect(forcedTouchMode({ ...desk, mode: "auto" })).toBeUndefined();
    expect(forcedTouchMode({ mode: "auto", mobileView: true })).toBe("on");
    expect(forcedTouchMode({ mode: "off", mobileView: true })).toBe("off");
    expect(forcedTouchMode({ ...desk, mode: "on" })).toBe("on");
  });
});
