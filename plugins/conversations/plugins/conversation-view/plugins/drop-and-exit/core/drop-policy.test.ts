import { test, expect } from "bun:test";
import { deliveryNote, exitSettlement, type ThreadEnd } from "./drop-policy";

test("the manual Drop & Close drops unmerged commits, keeps landed work", () => {
  expect(exitSettlement("none", "drop-and-close")).toBe("drop");
  expect(exitSettlement("pending", "drop-and-close")).toBe("drop");
  expect(exitSettlement("landed", "drop-and-close")).toBe("keep");
});

test("the agent-driven close never drops: nothing to land is delivered work", () => {
  expect(exitSettlement("none", "exit-clean")).toBe("deliver");
  expect(exitSettlement("pending", "exit-clean")).toBe("keep");
  expect(exitSettlement("landed", "exit-clean")).toBe("keep");
});

const BY_USER: ThreadEnd = { kind: "thread-ended", by: "user" };
const BY_HOST: ThreadEnd = {
  kind: "thread-ended",
  by: "host",
  why: "its decision closed",
};

test("a thread ended by the user or its host settles as exit_clean does", () => {
  for (const close of [BY_USER, BY_HOST]) {
    expect(exitSettlement("none", close)).toBe("deliver");
    expect(exitSettlement("pending", close)).toBe("keep");
    expect(exitSettlement("landed", close)).toBe("keep");
  }
});

test("the delivery note says how the run really ended", () => {
  expect(deliveryNote("exit-clean")).toBe(
    "Closed with exit_clean: finished with nothing to land.",
  );
  expect(deliveryNote(BY_USER)).toBe(
    "Ended by the user: the chat was closed with nothing to land.",
  );
  expect(deliveryNote(BY_HOST)).toBe(
    "Ended because its decision closed: the chat was closed with nothing to land.",
  );
  expect(deliveryNote(BY_USER)).not.toContain("exit_clean");
  expect(deliveryNote(BY_HOST)).not.toContain("exit_clean");
});
