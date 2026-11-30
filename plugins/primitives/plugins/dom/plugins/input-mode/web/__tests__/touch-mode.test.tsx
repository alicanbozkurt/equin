import { afterEach, describe, expect, it } from "vitest";
import { act, cleanup, render } from "@testing-library/react";
import {
  TouchModeAttribute,
  setTouchMode,
  useIsTouch,
  useTouchMode,
} from "../internal/input-mode";

function Probe() {
  const touch = useIsTouch();
  const mode = useTouchMode();
  return (
    <>
      <TouchModeAttribute />
      <i data-testid="probe">{`${mode}:${String(touch)}`}</i>
    </>
  );
}

afterEach(() => {
  cleanup();
  setTouchMode("auto");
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
});
