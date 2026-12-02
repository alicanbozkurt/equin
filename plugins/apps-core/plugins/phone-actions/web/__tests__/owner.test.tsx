import { describe, it, expect, afterEach } from "vitest";
import { act, cleanup, renderHook } from "@testing-library/react";
import { symbol } from "@plugins/ui/plugins/icons/core";
import {
  useNestedOffers,
  useOfferNested,
  useOtherSheetOpen,
  useSheetOpen,
  usePhoneButtonOwner,
} from "../internal/owner";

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

describe("nested offers", () => {
  const offer = (key: string, label: string) => ({
    key,
    actionId: "apps",
    label,
    icon: symbol("apps"),
    open: () => {},
  });

  it("a replaced list with the same offers is read anew", () => {
    const seen = renderHook(() => useNestedOffers());
    const embed = renderHook(
      ({ list }: { list: ReturnType<typeof offer>[] }) =>
        useOfferNested("embed:b", list),
      { initialProps: { list: [offer("embed:b:apps", "Demo Apps")] } },
    );
    const next = [offer("embed:b:apps", "Demo Apps")];
    embed.rerender({ list: next });
    expect(seen.result.current[0]).toBe(next[0]);
    act(() => embed.unmount());
  });

  it("the drawing button sees what an embed offers, while it offers it", () => {
    const list = [offer("embed:a:apps", "Demo Apps")];
    const seen = renderHook(() => useNestedOffers());
    expect(seen.result.current).toEqual([]);
    const embed = renderHook(() => useOfferNested("embed:a", list));
    expect(seen.result.current.map((o) => o.label)).toEqual(["Demo Apps"]);
    act(() => embed.unmount());
    expect(seen.result.current).toEqual([]);
  });

  it("an embed's open sheet sends the button away until it closes", () => {
    const away = renderHook(() => useOtherSheetOpen("page"));
    const own = renderHook(() => useOtherSheetOpen("embed:a"));
    const sheet = renderHook(
      ({ open }: { open: boolean }) => useSheetOpen("embed:a", open),
      { initialProps: { open: false } },
    );
    expect(away.result.current).toBe(false);
    sheet.rerender({ open: true });
    expect(away.result.current).toBe(true);
    // Its own sheet is not another's.
    expect(own.result.current).toBe(false);
    sheet.rerender({ open: false });
    expect(away.result.current).toBe(false);
  });
});
