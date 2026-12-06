import { describe, expect, test } from "bun:test";
import { initialFolds, isMessageOpen, toggleFold } from "./folds";

const m = (id: string, unread = false) => ({ id, unread });

describe("thread folds", () => {
  test("opens on the last message and the unread ones", () => {
    const f = initialFolds([m("a"), m("b", true), m("c")]);
    expect(isMessageOpen(f, "a", "c")).toBe(false);
    expect(isMessageOpen(f, "b", "c")).toBe(true);
    expect(isMessageOpen(f, "c", "c")).toBe(true);
  });

  test("a message that arrives while the thread is open opens, the last one included", () => {
    const f = initialFolds([m("a"), m("b")]);
    // A reply sent: the new last message.
    expect(isMessageOpen(f, "sent", "sent")).toBe(true);
    // The one that was last stays open.
    expect(isMessageOpen(f, "b", "sent")).toBe(true);
    // Another arrives after it: the reply stays open though no longer last.
    expect(isMessageOpen(f, "sent", "later")).toBe(true);
  });

  test("a click folds and reopens a message; the last never folds", () => {
    let f = initialFolds([m("a"), m("b")]);
    f = toggleFold(f, "a", "b");
    expect(isMessageOpen(f, "a", "b")).toBe(true);
    f = toggleFold(f, "a", "b");
    expect(isMessageOpen(f, "a", "b")).toBe(false);
    f = toggleFold(f, "b", "c");
    expect(isMessageOpen(f, "b", "c")).toBe(false);
    expect(isMessageOpen(f, "b", "b")).toBe(true);
  });
});
