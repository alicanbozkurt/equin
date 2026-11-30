import { describe, expect, test } from "bun:test";
import { claimOf, type HandoffSuccessorEntry } from "./successor";

const record = async () => {};
const claiming = (id: string): HandoffSuccessorEntry => ({
  id,
  claim: async () => ({ record }),
});
const declining = (id: string): HandoffSuccessorEntry => ({
  id,
  claim: async () => null,
});

describe("claimOf", () => {
  test("no successor claims: the hand-off continues in place", async () => {
    expect(await claimOf("conv-1", [declining("a")])).toBeNull();
    expect(await claimOf("conv-1", [])).toBeNull();
  });

  test("the one claiming successor takes it", async () => {
    const claim = await claimOf("conv-1", [declining("a"), claiming("b")]);
    expect(claim?.record).toBe(record);
  });

  test("two claims throw, naming both", () => {
    expect(claimOf("conv-1", [claiming("a"), claiming("b")])).rejects.toThrow(
      /"a", "b"/,
    );
  });
});
