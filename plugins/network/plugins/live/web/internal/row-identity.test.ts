import { describe, expect, it } from "bun:test";
import { keepRowIdentity, newRowIdentity } from "./row-identity";

describe("keepRowIdentity", () => {
  it("keeps a re-read row deeply equal to the one served, and its parts", () => {
    const id = newRowIdentity<{ id: string; event: { at: Date; n: number } }>();
    const a = { id: "a", event: { at: new Date(1), n: 1 } };
    const b = { id: "b", event: { at: new Date(2), n: 2 } };
    expect(keepRowIdentity(id, ["a", "b"], [a, b])).toEqual([a, b]);
    // A split re-reads both rows into new tuples: new objects, same content.
    const a2 = { id: "a", event: { at: new Date(1), n: 1 } };
    const b2 = { id: "b", event: { at: new Date(2), n: 3 } };
    const out = keepRowIdentity(id, ["a", "b"], [a2, b2]);
    expect(out[0]).toBe(a);
    expect(out[1]).not.toBe(b);
    expect(out[1]!.event.n).toBe(3);
  });

  it("forgets a row no longer served", () => {
    const id = newRowIdentity<{ v: number }>();
    const a = { v: 1 };
    keepRowIdentity(id, ["a"], [a]);
    keepRowIdentity(id, [], []);
    const a2 = { v: 1 };
    expect(keepRowIdentity(id, ["a"], [a2])[0]).toBe(a2);
  });
});
