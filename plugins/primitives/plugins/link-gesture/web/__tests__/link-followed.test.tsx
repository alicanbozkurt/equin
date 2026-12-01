import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { linkProps, onLinkFollowed } from "../internal/link-gesture";

// A link followed HERE announces itself to the DOM around it (a phone's
// drawer closes on it), whether or not the open changes anything; a link sent
// elsewhere (a new browser tab) does not.
function setup() {
  const target = { open: vi.fn(), href: vi.fn(() => "/pages") };
  vi.spyOn(window, "open").mockReturnValue(null);
  const { container } = render(
    <div>
      <button type="button" {...linkProps(target)}>
        Pages
      </button>
    </div>,
  );
  const followed = vi.fn();
  const off = onLinkFollowed(container, followed);
  return { target, followed, off, link: screen.getByText("Pages") };
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("onLinkFollowed", () => {
  it("hears a plain click, before the open runs", () => {
    const { target, followed, link } = setup();
    followed.mockImplementation(() =>
      expect(target.open).not.toHaveBeenCalled(),
    );
    fireEvent.click(link);
    expect(followed).toHaveBeenCalledTimes(1);
    expect(target.open).toHaveBeenCalledTimes(1);
  });

  it("does not hear a ⌘-click to a new tab", () => {
    const { followed, link } = setup();
    fireEvent.click(link, { metaKey: true });
    expect(followed).not.toHaveBeenCalled();
  });

  it("stops hearing once unsubscribed", () => {
    const { followed, off, link } = setup();
    off();
    fireEvent.click(link);
    expect(followed).not.toHaveBeenCalled();
  });
});
