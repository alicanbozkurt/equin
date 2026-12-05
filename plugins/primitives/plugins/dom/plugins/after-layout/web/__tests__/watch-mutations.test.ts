import { afterEach, describe, expect, it } from "vitest";

import {
  watchMutations,
  type MutationChanges,
} from "../internal/watch-mutations";

/** Lets jsdom deliver the queued MutationObserver records (a microtask). */
const delivered = (): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, 0));

describe("watchMutations", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("hands onChange the records of a delivery", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const runs: MutationChanges[] = [];
    const stop = watchMutations(root, { childList: true }, (changes) => {
      runs.push(changes);
    });
    const a = document.createElement("span");
    const b = document.createElement("span");
    root.append(a);
    root.append(b);
    await delivered();
    expect(runs).toHaveLength(1);
    const changes = runs[0]!;
    expect(changes).not.toBe("overflow");
    const added = (changes as readonly MutationRecord[]).flatMap((r) => [
      ...r.addedNodes,
    ]);
    expect(added).toEqual([a, b]);
    stop();
  });

  it("runs a returned write", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const stop = watchMutations(
      root,
      { childList: true },
      () => () => root.setAttribute("data-seen", ""),
    );
    root.append(document.createElement("span"));
    await delivered();
    expect(root.hasAttribute("data-seen")).toBe(true);
    stop();
  });

  it("stops: no run after the stop", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    let runs = 0;
    const stop = watchMutations(root, { childList: true }, () => {
      runs++;
    });
    stop();
    root.append(document.createElement("span"));
    await delivered();
    expect(runs).toBe(0);
  });

  it("hands overflow past 2,000 held records", async () => {
    const root = document.createElement("div");
    document.body.append(root);
    const runs: MutationChanges[] = [];
    const stop = watchMutations(root, { childList: true }, (changes) => {
      runs.push(changes);
    });
    // One delivery of 2,001 records (each append is its own record).
    for (let i = 0; i < 2_001; i++) root.append(document.createElement("i"));
    await delivered();
    expect(runs).toEqual(["overflow"]);
    // The next delivery holds records again.
    root.append(document.createElement("b"));
    await delivered();
    expect(runs).toHaveLength(2);
    expect(runs[1]).not.toBe("overflow");
    stop();
  });
});
