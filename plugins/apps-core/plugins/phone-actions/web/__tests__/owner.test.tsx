import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { usePhoneButtonOwner } from "../internal/owner";

afterEach(cleanup);

/** One candidate tab set: its claim, and whether it draws the button. */
function claim(id: string | null, depth: number) {
  return renderHook(
    ({ id, depth }: { id: string | null; depth: number }) =>
      usePhoneButtonOwner(id, depth),
    { initialProps: { id, depth } },
  );
}

describe("usePhoneButtonOwner", () => {
  it("a lone embed (no page claim) draws the button", () => {
    const embed = claim("embed:a", 0);
    expect(embed.result.current).toBe(true);
  });

  it("an embed inside a page that draws it defers, whichever claims first", () => {
    const embed = claim("embed:a", 1);
    const page = claim("page", 0);
    expect(page.result.current).toBe(true);
    expect(embed.result.current).toBe(false);
    // The page's button goes (a desktop-width resize): the embed takes over.
    act(() => page.unmount());
    expect(embed.result.current).toBe(true);
  });

  it("of two candidates at one depth, only the first draws", () => {
    const a = claim("embed:a", 1);
    const b = claim("embed:b", 1);
    expect(a.result.current).toBe(true);
    expect(b.result.current).toBe(false);
  });

  it("no claim (desktop, a chromeless document) never draws", () => {
    const none = claim(null, 0);
    expect(none.result.current).toBe(false);
  });
});
