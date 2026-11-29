import { render } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { forgetKeepScope, KeepScope, usePlaceClosed } from "../keep-scope";

function Holder({ onClosed }: { onClosed: () => void }) {
  usePlaceClosed(onClosed);
  return null;
}

describe("usePlaceClosed", () => {
  it("fires when its own place or an enclosing one is forgotten", () => {
    const onClosed = vi.fn();
    render(
      <KeepScope segment="t:tab1">
        <KeepScope segment="p:pane1">
          <Holder onClosed={onClosed} />
        </KeepScope>
      </KeepScope>,
    );
    forgetKeepScope("p:pane1");
    expect(onClosed).toHaveBeenCalledTimes(1);
    forgetKeepScope("t:tab1");
    expect(onClosed).toHaveBeenCalledTimes(2);
  });

  it("does not fire for another place, nor on an unmount", () => {
    const onClosed = vi.fn();
    const { unmount } = render(
      <KeepScope segment="p:pane2">
        <Holder onClosed={onClosed} />
      </KeepScope>,
    );
    forgetKeepScope("p:other");
    unmount();
    forgetKeepScope("p:pane2");
    expect(onClosed).not.toHaveBeenCalled();
  });

  it("never fires outside every KeepScope", () => {
    const onClosed = vi.fn();
    render(<Holder onClosed={onClosed} />);
    forgetKeepScope("p:any");
    expect(onClosed).not.toHaveBeenCalled();
  });
});
