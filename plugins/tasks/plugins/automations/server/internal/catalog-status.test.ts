import { describe, expect, test } from "bun:test";
import { TaskStatusSchema } from "@plugins/tasks/plugins/tasks-core/core";
import { catalogStatusMoved, FILED_CLOSED_STATUSES } from "./catalog-status";

const STATUSES = TaskStatusSchema.options;
const closed = (s: string) =>
  (FILED_CLOSED_STATUSES as readonly string[]).includes(s);

describe("catalogStatusMoved", () => {
  test("a running agent's turn moves nothing", () => {
    expect(catalogStatusMoved("in_progress", "need_action")).toBe(false);
    expect(catalogStatusMoved("need_action", "in_progress")).toBe(false);
    expect(catalogStatusMoved("in_progress", "held")).toBe(false);
    expect(catalogStatusMoved("new", "in_progress")).toBe(false);
  });

  test("closing or reopening a filing moves it", () => {
    expect(catalogStatusMoved("in_progress", "done")).toBe(true);
    expect(catalogStatusMoved("attempted", "dropped")).toBe(true);
    expect(catalogStatusMoved("dropped", "new")).toBe(true);
  });

  test("over every pair: moved exactly when closed-ness differs", () => {
    for (const a of STATUSES) {
      for (const b of STATUSES) {
        expect(`${a}→${b}:${catalogStatusMoved(a, b)}`).toBe(
          `${a}→${b}:${closed(a) !== closed(b)}`,
        );
      }
    }
  });
});
