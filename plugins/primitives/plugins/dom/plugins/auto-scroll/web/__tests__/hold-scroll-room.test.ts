import { afterEach, describe, expect, it, vi } from "vitest";
import { holdScrollRoom } from "../hold-scroll-room";

/**
 * A scroller with a layout of its own (jsdom has none): `content` px of
 * content, the marker's place in the flow the content's top (it is the first
 * child). The scroll height is the further of the content's end and the
 * marker's (offset by its `top`), and the offset clamps as a browser clamps
 * it.
 */
const realRect = HTMLElement.prototype.getBoundingClientRect;
afterEach(() => {
  HTMLElement.prototype.getBoundingClientRect = realRect;
  document.body.replaceChildren();
});

function fakeScroller(content: number, viewport: number, scrollTop: number) {
  const el = document.createElement("div");
  document.body.append(el);
  let top = scrollTop;
  const layout = { content };
  const marker = () =>
    el.querySelector<HTMLElement>("[data-scroll-room]") ?? null;
  const markerEnd = () => {
    const m = marker();
    return m === null ? 0 : parseFloat(m.style.top) || 0;
  };
  const height = () => Math.max(viewport, layout.content, markerEnd());
  const clamp = () => Math.min(top, Math.max(0, height() - viewport));
  Object.defineProperties(el, {
    clientHeight: { get: () => viewport },
    clientTop: { get: () => 0 },
    scrollHeight: { get: height },
    scrollTop: {
      get: clamp,
      set: (v: number) => {
        top = v;
        el.dispatchEvent(new Event("scroll"));
      },
    },
    getBoundingClientRect: {
      value: () => DOMRect.fromRect({ y: 0, height: viewport }),
    },
  });
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this.dataset.scrollRoom === undefined) return realRect.call(this);
    // Content coordinates minus the offset: what a browser reports.
    return DOMRect.fromRect({ y: markerEnd() - 1 - clamp(), height: 1 });
  };
  /** Where the end is held, or null with no marker. */
  const heldEnd = () => (marker() === null ? null : markerEnd());
  return { el, layout, heldEnd };
}

describe("holdScrollRoom", () => {
  it("holds the end where the viewport's bottom is, so the offset never clamps", () => {
    // 1000 px of content, a 400 px viewport at the very end.
    const { el, layout, heldEnd } = fakeScroller(1000, 400, 600);
    const hold = holdScrollRoom(el);
    expect(heldEnd()).toBe(1000);
    layout.content = 950;
    expect(el.scrollTop).toBe(600);
    hold.landed();
    expect(el.scrollTop).toBe(600);
    expect(heldEnd()).toBe(1000);
  });

  it("needs no amount: however much leaves, the viewport stays", () => {
    const { el, layout } = fakeScroller(1000, 400, 600);
    const hold = holdScrollRoom(el);
    layout.content = 300;
    hold.landed();
    expect(el.scrollTop).toBe(600);
  });

  it("lets go once the shrink landed far enough below the viewport", () => {
    const { el, layout, heldEnd } = fakeScroller(1000, 400, 100);
    const hold = holdScrollRoom(el);
    layout.content = 950;
    hold.landed();
    expect(heldEnd()).toBe(null);
  });

  it("follows the reader up, and lets go once the content reaches past it", () => {
    const { el, layout, heldEnd } = fakeScroller(1000, 400, 600);
    const hold = holdScrollRoom(el);
    layout.content = 950;
    hold.landed();
    el.scrollTop = 580;
    expect(heldEnd()).toBe(980);
    el.scrollTop = 500;
    expect(heldEnd()).toBe(null);
  });

  it("never re-grows from the content: a paged list releasing rows meanwhile", () => {
    const { el, layout, heldEnd } = fakeScroller(1000, 400, 600);
    holdScrollRoom(el);
    layout.content = 700;
    el.dispatchEvent(new Event("scroll"));
    expect(heldEnd()).toBe(1000);
  });

  it("holds until every shrink landed (two quick Dones)", () => {
    const { el, layout, heldEnd } = fakeScroller(1000, 400, 600);
    const first = holdScrollRoom(el);
    const second = holdScrollRoom(el);
    layout.content = 950;
    first.landed();
    layout.content = 900;
    second.landed();
    expect(heldEnd()).toBe(1000);
    expect(el.scrollTop).toBe(600);
  });

  it("is the scroller's first child, so the content shrinking never moves its place", () => {
    const { el } = fakeScroller(1000, 400, 600);
    el.append(document.createElement("section"));
    holdScrollRoom(el);
    expect(el.firstElementChild?.hasAttribute("data-scroll-room")).toBe(true);
  });

  it("holds nothing at the top: there is no offset to clamp", () => {
    const { el, layout, heldEnd } = fakeScroller(1000, 400, 0);
    const hold = holdScrollRoom(el);
    expect(heldEnd()).toBe(null);
    layout.content = 300;
    hold.landed();
    expect(heldEnd()).toBe(null);
  });

  it("lets go once the reader is back at the top, whatever the content", () => {
    // A short list in a pane: the content never reaches past the floor again.
    const { el, layout, heldEnd } = fakeScroller(500, 400, 100);
    const hold = holdScrollRoom(el);
    layout.content = 200;
    hold.landed();
    expect(heldEnd()).toBe(500);
    el.scrollTop = 0;
    expect(heldEnd()).toBe(null);
  });

  it("keeps a pinned anchor where it was on screen while the shrink lands", () => {
    // A section's sticky header at 48 px, its own section folding away under
    // it: the header is carried off with the section's end unless the
    // scroller follows it back, frame by frame.
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frames.push(cb);
      return frames.length;
    });
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const { el, layout, heldEnd } = fakeScroller(4000, 900, 3100);
    const header = document.createElement("header");
    el.append(header);
    let headerTop = 48;
    const fakeRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this === header)
        return DOMRect.fromRect({ y: headerTop, height: 40 });
      return fakeRect.call(this);
    };
    const hold = holdScrollRoom(el, { anchor: header });
    // Mid-fold: the section's end carried the header up by 1000 px.
    layout.content = 3000;
    headerTop = -952;
    frames.shift()!(0);
    expect(el.scrollTop).toBe(2100);
    // The fold's last frame, laid out before any frame callback after it.
    layout.content = 1000;
    headerTop = -900;
    hold.landed();
    expect(el.scrollTop).toBe(1152);
    // The empty space below is the viewport's bottom, given back on scroll.
    expect(heldEnd()).toBe(2052);
    vi.restoreAllMocks();
  });

  it("switches the browser's scroll anchoring off only while an anchored shrink lands", () => {
    // The browser would anchor on a box of its own (one inside the content
    // folding away), and every offset it wrote would read as the reader
    // scrolling up: the floor lowered, the view sliding through the fold.
    vi.spyOn(window, "requestAnimationFrame").mockImplementation(() => 1);
    vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => {});
    const { el, layout } = fakeScroller(4000, 900, 3100);
    el.style.overflowAnchor = "auto";
    const header = document.createElement("header");
    el.append(header);
    const fakeRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this === header) return DOMRect.fromRect({ y: 0, height: 40 });
      return fakeRect.call(this);
    };
    const plain = holdScrollRoom(el);
    expect(el.style.overflowAnchor).toBe("auto");
    const anchored = holdScrollRoom(el, { anchor: header });
    expect(el.style.overflowAnchor).toBe("none");
    layout.content = 3000;
    anchored.landed();
    // Given back as soon as no landing shrink has an anchor, the hold kept.
    expect(el.style.overflowAnchor).toBe("auto");
    plain.landed();
    expect(el.style.overflowAnchor).toBe("auto");
    vi.restoreAllMocks();
  });

  it("keeps the browser's anchoring for a shrink whose anchor is off screen", () => {
    // Content folding away above the viewport: the browser's anchoring is
    // what holds the view still there.
    const { el } = fakeScroller(4000, 900, 3100);
    const header = document.createElement("header");
    el.append(header);
    const fakeRect = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      if (this === header) return DOMRect.fromRect({ y: -2000, height: 40 });
      return fakeRect.call(this);
    };
    holdScrollRoom(el, { anchor: header });
    expect(el.style.overflowAnchor).toBe("");
  });

  it("never holds a stick-to-bottom follower's end", () => {
    const { el, heldEnd } = fakeScroller(1000, 400, 600);
    el.setAttribute("data-scroll-follows", "");
    holdScrollRoom(el);
    expect(heldEnd()).toBe(null);
  });
});
