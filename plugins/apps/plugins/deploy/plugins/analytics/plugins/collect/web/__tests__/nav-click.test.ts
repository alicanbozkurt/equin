/**
 * The in-site click listener: every plain click is remembered with its page
 * and placement, for the path change it may cause — no control opts in.
 */
import { afterEach, describe, expect, it } from "vitest";
import { createPageSectionRegistry } from "../internal/page-sections";
import { createNavClickCauses, watchNavClicks } from "../internal/nav-click";

const PATH = "/about";

function harness(inScope = () => true) {
  const sections = createPageSectionRegistry();
  const causes = createNavClickCauses();
  let now = 1_000;
  cleanups.push(
    watchNavClicks(document, causes, {
      inScope,
      path: () => PATH,
      sectionOf: (path, el) => sections.sectionOf(path, el),
      wallNow: () => now,
    }),
  );
  return {
    sections,
    causes,
    tick: (ms: number) => {
      now += ms;
    },
  };
}

const cleanups: (() => void)[] = [];
afterEach(() => {
  cleanups.splice(0).forEach((f) => f());
  document.body.innerHTML = "";
});

describe("nav clicks", () => {
  it("remembers a click on any control with its page, placement and time", () => {
    const { causes } = harness();
    document.body.innerHTML = `<nav data-link-placement="header"><button><span id="t">Vision</span></button></nav>`;
    document.getElementById("t")!.click();
    expect(causes.take()).toEqual({ page: PATH, link: "header", at: 1_000 });
    expect(causes.take()).toBeNull();
  });

  it("names an unnamed control by its page section, else (unplaced)", () => {
    const { sections, causes } = harness();
    document.body.innerHTML = `<section id="s"><div role="button" id="card">Agents</div></section><button id="out">x</button>`;
    sections.register(PATH, document.getElementById("s")!, "apps/gallery");
    document.getElementById("card")!.click();
    expect(causes.take()?.link).toBe("apps/gallery");
    document.getElementById("out")!.click();
    expect(causes.take()?.link).toBe("(unplaced)");
  });

  it("keeps only the latest click", () => {
    const { causes, tick } = harness();
    document.body.innerHTML = `<div data-link-placement="a"><button id="a">a</button></div><div data-link-placement="b"><button id="b">b</button></div>`;
    document.getElementById("a")!.click();
    tick(100);
    document.getElementById("b")!.click();
    expect(causes.take()).toEqual({ page: PATH, link: "b", at: 1_100 });
  });

  it("ignores a modified click, and a click while the address is another app's", () => {
    const { causes } = harness();
    document.body.innerHTML = `<button id="b">b</button>`;
    const b = document.getElementById("b")!;
    b.dispatchEvent(new MouseEvent("click", { bubbles: true, metaKey: true }));
    expect(causes.take()).toBeNull();
    cleanups.splice(0).forEach((f) => f());
    const other = harness(() => false);
    b.click();
    expect(other.causes.take()).toBeNull();
  });

  it("forgets a click on Back / Forward", () => {
    const { causes } = harness();
    document.body.innerHTML = `<button id="b">b</button>`;
    document.getElementById("b")!.click();
    causes.forget();
    expect(causes.take()).toBeNull();
  });
});
