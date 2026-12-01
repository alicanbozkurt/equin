import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  insertIntoWishDraft,
  openWish,
  presentWish,
  setWishOpen,
  useWishSurface,
  wishOpenState,
  type WishSurface,
} from "./open-store";

function Probe({ surface }: { surface: WishSurface }) {
  const { open, insert } = useWishSurface(surface);
  return <i>{`${String(open)},${insert === undefined ? "none" : "insert"}`}</i>;
}

const flushMicrotasks = () => new Promise<void>((r) => queueMicrotask(r));

/** Close the draft wherever it is, and release every surface. */
async function reset(...releases: (() => void)[]): Promise<void> {
  setWishOpen("popover", false);
  setWishOpen("sheet", false);
  for (const release of releases) release();
  await flushMicrotasks();
}

// A static render to HTML (react-dom/server, no DOM) reads the store as it
// stands.
describe("useWishSurface under a server render", () => {
  it("answers closed with nothing pending", () => {
    expect(renderToStaticMarkup(<Probe surface="popover" />)).toBe(
      "<i>false,none</i>",
    );
  });

  it("answers what a caller opened it with", async () => {
    const release = presentWish("popover");
    expect(insertIntoWishDraft("hello")).toBe("opened");
    try {
      expect(renderToStaticMarkup(<Probe surface="popover" />)).toBe(
        "<i>true,insert</i>",
      );
    } finally {
      await reset(release);
    }
  });
});

// The draft is open only while a surface draws it: an open nobody shows
// would wait, and pop up later in another app (a held phone button).
describe("the Wish draft opens only where it is drawn", () => {
  it("refuses an outside open while no surface draws it", () => {
    expect(openWish({ seed: "x" })).toBe("not-drawn");
    expect(insertIntoWishDraft("x")).toBe("not-drawn");
    expect(wishOpenState.isOpen()).toBe(false);
  });

  it("closes once the last surface drawing it is gone", async () => {
    const release = presentWish("sheet");
    expect(openWish()).toBe("opened");
    expect(wishOpenState.isOpen()).toBe(true);
    release();
    await flushMicrotasks();
    expect(wishOpenState.isOpen()).toBe(false);
  });

  it("stays open when one surface hands over to another in the same commit", async () => {
    const phone = presentWish("sheet");
    expect(openWish()).toBe("opened");
    phone();
    const popover = presentWish("popover");
    await flushMicrotasks();
    expect(renderToStaticMarkup(<Probe surface="popover" />)).toBe(
      "<i>true,none</i>",
    );
    await reset(popover);
  });

  it("a release is counted once", async () => {
    const a = presentWish("sheet");
    const b = presentWish("sheet");
    expect(openWish()).toBe("opened");
    a();
    a();
    await flushMicrotasks();
    expect(wishOpenState.isOpen()).toBe(true);
    b();
    await flushMicrotasks();
    expect(wishOpenState.isOpen()).toBe(false);
  });
});

// A laptop testing the phone layout draws both the floating bar's popover and
// the phone button's sheet: the draft is open in one of them only.
describe("with both surfaces drawn", () => {
  it("an outside open goes to the popover", async () => {
    const popover = presentWish("popover");
    const sheet = presentWish("sheet");
    expect(insertIntoWishDraft("picked")).toBe("opened");
    expect(renderToStaticMarkup(<Probe surface="popover" />)).toBe(
      "<i>true,insert</i>",
    );
    expect(wishOpenState.isOpen()).toBe(false);
    await reset(popover, sheet);
  });

  it("opened from the sheet, it stays there and an insert lands there", async () => {
    const popover = presentWish("popover");
    const sheet = presentWish("sheet");
    wishOpenState.setOpen(true);
    expect(insertIntoWishDraft("picked")).toBe("opened");
    expect(wishOpenState.isOpen()).toBe(true);
    expect(renderToStaticMarkup(<Probe surface="popover" />)).toBe(
      "<i>false,none</i>",
    );
    expect(renderToStaticMarkup(<Probe surface="sheet" />)).toBe(
      "<i>true,insert</i>",
    );
    // The popover, not showing it, cannot close it.
    setWishOpen("popover", false);
    expect(wishOpenState.isOpen()).toBe(true);
    await reset(popover, sheet);
  });

  it("the sheet going away hands the open draft to the popover", async () => {
    const popover = presentWish("popover");
    const sheet = presentWish("sheet");
    wishOpenState.setOpen(true);
    sheet();
    await flushMicrotasks();
    expect(renderToStaticMarkup(<Probe surface="popover" />)).toBe(
      "<i>true,none</i>",
    );
    await reset(popover);
  });
});
