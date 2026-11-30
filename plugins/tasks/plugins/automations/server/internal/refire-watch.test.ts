import { describe, expect, test } from "bun:test";
import { filingSettled } from "./refire-watch";

const TASK = "task-1";
const ev = (kind: string, taskId = TASK) => ({ kind, taskId });

describe("filingSettled", () => {
  test("only the filed task's own settle counts", () => {
    expect(filingSettled([ev("settled")], TASK)).toBe(true);
    expect(filingSettled([ev("settled", "task-2")], TASK)).toBe(false);
    expect(filingSettled([ev("stopped"), ev("held")], TASK)).toBe(false);
  });
});
