import { describe, expect, it } from "bun:test";
import { forcedTouchMode, resolveTouch } from "./input-mode";

describe("resolveTouch", () => {
  it("lets a forced mode win over the device", () => {
    expect(
      resolveTouch({ mode: "on", deviceTouch: false, phoneWindow: false }),
    ).toBe(true);
    expect(
      resolveTouch({ mode: "off", deviceTouch: true, phoneWindow: true }),
    ).toBe(false);
  });
  it("on Auto, answers the device, or touch inside the phone window", () => {
    expect(
      resolveTouch({ mode: "auto", deviceTouch: true, phoneWindow: false }),
    ).toBe(true);
    expect(
      resolveTouch({ mode: "auto", deviceTouch: false, phoneWindow: true }),
    ).toBe(true);
    expect(
      resolveTouch({ mode: "auto", deviceTouch: false, phoneWindow: false }),
    ).toBe(false);
  });
});

describe("forcedTouchMode", () => {
  it("stamps only what CSS cannot see", () => {
    expect(
      forcedTouchMode({ mode: "auto", phoneWindow: false }),
    ).toBeUndefined();
    expect(forcedTouchMode({ mode: "auto", phoneWindow: true })).toBe("on");
    expect(forcedTouchMode({ mode: "off", phoneWindow: true })).toBe("off");
    expect(forcedTouchMode({ mode: "on", phoneWindow: false })).toBe("on");
  });
});
