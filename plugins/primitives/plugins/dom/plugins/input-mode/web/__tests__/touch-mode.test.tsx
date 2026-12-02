import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import {
  InputModeAttributes,
  isFingerPointer,
  setMobileView,
  setTouchMode,
  useIsPhone,
  useIsTouch,
  useTouchMode,
} from "../internal/input-mode";

function Probe() {
  const touch = useIsTouch();
  const mode = useTouchMode();
  const phone = useIsPhone();
  return (
    <>
      <InputModeAttributes />
      <i data-testid="probe">{`${mode}:${String(touch)}`}</i>
      <i data-testid="phone">{String(phone)}</i>
    </>
  );
}

afterEach(() => {
  cleanup();
  setTouchMode("auto");
  setMobileView(false);
});

describe("Touch mode", () => {
  it("forces touch and stamps <html>, and Auto puts the device back", () => {
    const { getByTestId } = render(<Probe />);
    const root = document.documentElement;
    expect(getByTestId("probe").textContent).toBe("auto:false");
    expect(root.hasAttribute("data-touch-mode")).toBe(false);

    act(() => setTouchMode("on"));
    expect(getByTestId("probe").textContent).toBe("on:true");
    expect(root.getAttribute("data-touch-mode")).toBe("on");

    act(() => setTouchMode("off"));
    expect(getByTestId("probe").textContent).toBe("off:false");
    expect(root.getAttribute("data-touch-mode")).toBe("off");

    act(() => setTouchMode("auto"));
    expect(getByTestId("probe").textContent).toBe("auto:false");
    expect(root.hasAttribute("data-touch-mode")).toBe(false);
  });

  it("counts a mouse press as a finger's only while touch is forced", () => {
    expect(isFingerPointer("touch")).toBe(true);
    expect(isFingerPointer("mouse")).toBe(false);
    setTouchMode("on");
    expect(isFingerPointer("mouse")).toBe(true);
    expect(isFingerPointer("pen")).toBe(false);
    setTouchMode("off");
    expect(isFingerPointer("mouse")).toBe(false);
    // Auto: a mouse only in Mobile view counts as a finger.
    setTouchMode("auto");
    expect(isFingerPointer("mouse")).toBe(false);
    setMobileView(true);
    expect(isFingerPointer("mouse")).toBe(true);
  });
});

describe("Mobile view", () => {
  it("draws this tab as a phone's, touch under Auto, and stamps <html>", () => {
    const { getByTestId } = render(<Probe />);
    const root = document.documentElement;
    expect(getByTestId("phone").textContent).toBe("false");
    expect(root.getAttribute("data-mobile-view")).toBe("off");

    act(() => setMobileView(true));
    expect(getByTestId("phone").textContent).toBe("true");
    expect(getByTestId("probe").textContent).toBe("auto:true");
    expect(root.getAttribute("data-mobile-view")).toBe("on");
    expect(root.getAttribute("data-touch-mode")).toBe("on");

    // Touch mode Off keeps the mouse in Mobile view.
    act(() => setTouchMode("off"));
    expect(getByTestId("probe").textContent).toBe("off:false");
    expect(getByTestId("phone").textContent).toBe("true");
  });

  it("follows the equin:mobile-view event (the browser extension's switch)", () => {
    const { getByTestId } = render(<Probe />);
    act(() => {
      window.dispatchEvent(
        new CustomEvent("equin:mobile-view", { detail: "on" }),
      );
    });
    expect(getByTestId("phone").textContent).toBe("true");
    act(() => {
      window.dispatchEvent(
        new CustomEvent("equin:mobile-view", { detail: "off" }),
      );
    });
    expect(getByTestId("phone").textContent).toBe("false");
  });
});
