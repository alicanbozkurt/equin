import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import {
  insertIntoWishDraft,
  openWish,
  presentWish,
  setWishOpen,
  useWishOpenState,
  wishOpenState,
} from "./open-store";

function Probe() {
  const { open, insert } = useWishOpenState();
  return <i>{`${String(open)},${insert === undefined ? "none" : "insert"}`}</i>;
}

// A static render to HTML (react-dom/server, no DOM) reads the store as it
// stands.
describe("useWishOpenState under a server render", () => {
  it("answers closed with nothing pending", () => {
    expect(renderToStaticMarkup(<Probe />)).toBe("<i>false,none</i>");
  });

  it("answers what a caller opened it with", () => {
    const release = presentWish();
    expect(insertIntoWishDraft("hello")).toBe("opened");
    try {
      expect(renderToStaticMarkup(<Probe />)).toBe("<i>true,insert</i>");
    } finally {
      setWishOpen(false);
      release();
    }
  });
});

const flushMicrotasks = () => new Promise<void>((r) => queueMicrotask(r));

// The draft is open only while a surface draws it: an open nobody shows
// would wait, and pop up later in another app (a held phone button).
describe("the Wish draft opens only where it is drawn", () => {
  it("refuses an outside open while no surface draws it", () => {
    expect(openWish({ seed: "x" })).toBe("not-drawn");
    expect(insertIntoWishDraft("x")).toBe("not-drawn");
    expect(wishOpenState.isOpen()).toBe(false);
  });

  it("closes once the last surface drawing it is gone", async () => {
    const release = presentWish();
    expect(openWish()).toBe("opened");
    release();
    await flushMicrotasks();
    expect(wishOpenState.isOpen()).toBe(false);
  });

  it("stays open when one surface hands over to another in the same commit", async () => {
    const phone = presentWish();
    expect(openWish()).toBe("opened");
    phone();
    const popover = presentWish();
    await flushMicrotasks();
    expect(wishOpenState.isOpen()).toBe(true);
    setWishOpen(false);
    popover();
    await flushMicrotasks();
  });

  it("a release is counted once", async () => {
    const a = presentWish();
    const b = presentWish();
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
