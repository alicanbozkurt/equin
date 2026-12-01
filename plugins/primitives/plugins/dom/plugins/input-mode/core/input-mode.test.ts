import { describe, expect, it } from "bun:test";
import { forcedTouchMode, resolveTouch } from "./input-mode";

const desk = { phoneWindow: false, phoneSized: false };

describe("resolveTouch", () => {
  it("lets a forced mode win over the device", () => {
    expect(resolveTouch({ ...desk, mode: "on", deviceTouch: false })).toBe(
      true,
    );
    expect(
      resolveTouch({
        mode: "off",
        deviceTouch: true,
        phoneWindow: true,
        phoneSized: true,
      }),
    ).toBe(false);
  });
  it("on Auto, answers the device, or touch inside the phone window", () => {
    expect(resolveTouch({ ...desk, mode: "auto", deviceTouch: true })).toBe(
      true,
    );
    expect(
      resolveTouch({
        ...desk,
        mode: "auto",
        deviceTouch: false,
        phoneWindow: true,
      }),
    ).toBe(true);
    expect(resolveTouch({ ...desk, mode: "auto", deviceTouch: false })).toBe(
      false,
    );
  });
  it("on Auto, a narrow desktop window stays a mouse's", () => {
    expect(
      resolveTouch({
        ...desk,
        mode: "auto",
        deviceTouch: false,
        phoneSized: true,
      }),
    ).toBe(false);
  });
  it("on Phone-sized, touch only in a phone-sized window or the phone window", () => {
    const phone = { mode: "phone" as const, deviceTouch: false };
    expect(resolveTouch({ ...desk, ...phone })).toBe(false);
    expect(resolveTouch({ ...desk, ...phone, phoneSized: true })).toBe(true);
    expect(resolveTouch({ ...desk, ...phone, phoneWindow: true })).toBe(true);
    // A real touch device stays touch at any width.
    expect(resolveTouch({ ...desk, ...phone, deviceTouch: true })).toBe(true);
  });
});

describe("forcedTouchMode", () => {
  it("stamps only what CSS cannot see", () => {
    expect(forcedTouchMode({ ...desk, mode: "auto" })).toBeUndefined();
    expect(
      forcedTouchMode({ ...desk, mode: "auto", phoneSized: true }),
    ).toBeUndefined();
    expect(forcedTouchMode({ ...desk, mode: "auto", phoneWindow: true })).toBe(
      "on",
    );
    expect(forcedTouchMode({ ...desk, mode: "off", phoneWindow: true })).toBe(
      "off",
    );
    expect(forcedTouchMode({ ...desk, mode: "on" })).toBe("on");
    expect(forcedTouchMode({ ...desk, mode: "phone" })).toBeUndefined();
    expect(forcedTouchMode({ ...desk, mode: "phone", phoneSized: true })).toBe(
      "on",
    );
  });
});
