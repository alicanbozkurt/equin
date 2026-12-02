import { describe, expect, test } from "bun:test";
import {
  BACK_CLAIM_MARK,
  createBackClaims,
  type BackClaims,
} from "./back-claims";

/**
 * A session history: entries, a cursor, traversals delivered as popstate to
 * `onPop` (what the pane router's listener does), and tasks run by `flush`.
 */
function fakePage() {
  const entries: { url: string; state: unknown }[] = [
    { url: "/tasks", state: { route: ["tasks"] } },
  ];
  let at = 0;
  const tasks: (() => void)[] = [];
  const restored: string[] = [];
  let claims!: BackClaims;

  function traverse(delta: number): void {
    const to = at + delta;
    if (to < 0 || to >= entries.length) return;
    tasks.push(() => {
      at = to;
      if (!claims.interceptPopState()) restored.push(entries[at]!.url);
    });
  }

  const history = {
    get state() {
      return entries[at]!.state;
    },
    pushState(state: unknown, _t: string, url?: string | URL | null) {
      entries.splice(at + 1);
      entries.push({ url: String(url), state: structuredClone(state) });
      at++;
    },
    replaceState(state: unknown, _t: string, url?: string | URL | null) {
      entries[at] = { url: String(url), state: structuredClone(state) };
    },
    back: () => traverse(-1),
    forward: () => traverse(1),
    go: (d?: number) => traverse(d ?? 0),
  };
  const location = {
    get pathname() {
      return entries[at]!.url;
    },
    search: "",
    hash: "",
  };
  claims = createBackClaims({
    history,
    location,
    later: (fn) => tasks.push(fn),
  });

  function flush(): void {
    while (tasks.length > 0) tasks.shift()!();
  }
  /** The router navigating: a write through `routeWrite`, then shell:navigate. */
  function navigate(url: string, mode: "push" | "replace" = "push"): void {
    const w = claims.routeWrite({ state: { route: [url] }, mode });
    if (w.mode === "push") history.pushState(w.state, "", url);
    else history.replaceState(w.state, "", url);
    claims.noteWrite();
  }
  return {
    claims,
    flush,
    navigate,
    restored,
    back: () => {
      history.back();
      flush();
    },
    forward: () => {
      history.forward();
      flush();
    },
    get at() {
      return at;
    },
    get url() {
      return entries[at]!.url;
    },
    get length() {
      return entries.length;
    },
    get state() {
      return entries[at]!.state as Record<string, unknown>;
    },
  };
}

describe("back claims", () => {
  test("Back closes the claim instead of navigating, and history ends as it began", () => {
    const page = fakePage();
    page.navigate("/tasks/t/1");
    let closed = 0;
    let release: () => void = () => {};
    release = page.claims.add({
      tabId: undefined,
      onBack: () => {
        closed++;
        release();
      },
    });
    page.flush();
    expect(page.length).toBe(3);
    expect(page.state[BACK_CLAIM_MARK]).toBeDefined();
    page.back();
    expect(closed).toBe(1);
    expect(page.restored).toEqual([]);
    expect(page.url).toBe("/tasks/t/1");
    // The next Back navigates.
    page.back();
    expect(page.restored).toEqual(["/tasks"]);
  });

  test("a claim still open after its Back takes the next press too", () => {
    const page = fakePage();
    let presses = 0;
    page.claims.add({ tabId: undefined, onBack: () => presses++ });
    page.flush();
    page.back();
    page.flush();
    page.back();
    expect(presses).toBe(2);
    expect(page.restored).toEqual([]);
  });

  test("nested claims close top-down, one per press", () => {
    const page = fakePage();
    const order: string[] = [];
    const releases: Record<string, () => void> = {};
    for (const name of ["selection", "sheet"]) {
      releases[name] = page.claims.add({
        tabId: undefined,
        onBack: () => {
          order.push(name);
          releases[name]!();
        },
      });
    }
    page.flush();
    page.back();
    page.flush();
    page.back();
    page.flush();
    expect(order).toEqual(["sheet", "selection"]);
    page.navigate("/tasks/t/2");
    page.back();
    expect(page.restored).toEqual(["/tasks"]);
  });

  test("a claim closed by ✕ leaves a stale sentinel that the next push replaces", () => {
    const page = fakePage();
    const release = page.claims.add({ tabId: undefined, onBack: () => {} });
    page.flush();
    release();
    page.flush();
    expect(page.length).toBe(2);
    page.navigate("/tasks/t/1");
    expect(page.length).toBe(2);
    page.back();
    expect(page.restored).toEqual(["/tasks"]);
    expect(page.at).toBe(0);
  });

  test("Back from a stale sentinel skips the identical entry under it", () => {
    const page = fakePage();
    page.navigate("/tasks/t/1");
    const release = page.claims.add({ tabId: undefined, onBack: () => {} });
    page.flush();
    release();
    page.flush();
    page.back();
    // One press: past the duplicate, onto the screen before.
    expect(page.url).toBe("/tasks");
    expect(page.restored).toEqual(["/tasks"]);
  });

  test("navigating while the claim is open replaces the sentinel; the claim re-arms over the new entry", () => {
    const page = fakePage();
    let presses = 0;
    page.claims.add({ tabId: undefined, onBack: () => presses++ });
    page.flush();
    page.navigate("/tasks/t/1");
    page.flush();
    expect(page.length).toBe(3);
    expect(page.state[BACK_CLAIM_MARK]).toBeDefined();
    page.back();
    expect(presses).toBe(1);
    expect(page.url).toBe("/tasks/t/1");
  });

  test("a replace while the sentinel is on top keeps it a sentinel, and Back keeps the screen", () => {
    const page = fakePage();
    let release: () => void = () => {};
    release = page.claims.add({ tabId: undefined, onBack: () => release() });
    page.flush();
    page.navigate("/tasks;view=open", "replace");
    expect(page.state[BACK_CLAIM_MARK]).toBeDefined();
    page.back();
    expect(page.restored).toEqual([]);
    expect(page.url).toBe("/tasks;view=open");
    expect(page.state[BACK_CLAIM_MARK]).toBeUndefined();
  });

  test("a claim of a tab not focused never takes Back", () => {
    const page = fakePage();
    page.navigate("/tasks/t/1");
    page.claims.setTabGate((tabId) => tabId === "a");
    let presses = 0;
    page.claims.add({ tabId: "b", onBack: () => presses++ });
    page.flush();
    expect(page.length).toBe(2);
    page.back();
    expect(presses).toBe(0);
    expect(page.restored).toEqual(["/tasks"]);
  });

  test("navigateBack goes to the screen before, past an armed sentinel", () => {
    const page = fakePage();
    page.navigate("/tasks/t/1");
    let presses = 0;
    page.claims.add({ tabId: undefined, onBack: () => presses++ });
    page.flush();
    page.claims.navigateBack();
    page.flush();
    expect(presses).toBe(0);
    expect(page.url).toBe("/tasks");
    expect(page.restored).toEqual(["/tasks"]);
  });

  test("a view switched while the claim was open, then ✕: one Back leaves the screen", () => {
    const page = fakePage();
    page.navigate("/tasks/t/1");
    const release = page.claims.add({ tabId: undefined, onBack: () => {} });
    page.flush();
    page.navigate("/tasks/t/1;view=open", "replace");
    release();
    page.flush();
    page.back();
    expect(page.url).toBe("/tasks");
    expect(page.restored).toEqual(["/tasks"]);
  });

  test("navigateBack from a rewritten armed sentinel navigates, the claim untouched", () => {
    const page = fakePage();
    page.navigate("/tasks/t/1");
    let presses = 0;
    page.claims.add({ tabId: undefined, onBack: () => presses++ });
    page.flush();
    page.navigate("/tasks/t/1;view=open", "replace");
    page.claims.navigateBack();
    page.flush();
    expect(presses).toBe(0);
    expect(page.url).toBe("/tasks");
  });
});
