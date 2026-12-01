import { describe, expect, test } from "bun:test";
import { armWallInstant } from "./wall-instant";

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const DAY_MS = 24 * 60 * 60 * 1000;

describe("armWallInstant", () => {
  test("fires once the wall clock reaches the instant", async () => {
    let fired = 0;
    armWallInstant(Date.now() + 20, () => fired++, "schedule");
    await wait(60);
    expect(fired).toBe(1);
  });

  test("an instant past setTimeout's range does not fire at once", async () => {
    // A raw setTimeout of 31 days overflows its 2^31 − 1 ms range and fires
    // in 1 ms — the month clock's loop (report-1796147084-kewy88).
    let fired = 0;
    const cancel = armWallInstant(
      Date.now() + 31 * DAY_MS,
      () => fired++,
      "schedule",
    );
    try {
      await wait(40);
      expect(fired).toBe(0);
    } finally {
      cancel();
    }
  });

  test("a timer that fires before the wall clock reaches the instant re-arms", async () => {
    let now = 0;
    let fired = 0;
    armWallInstant(30, () => fired++, "schedule", { now: () => now });
    await wait(60); // the timer fired, the injected clock still reads 0
    expect(fired).toBe(0);
    now = 30;
    await wait(60);
    expect(fired).toBe(1);
  });

  test("an instant already past fires on the next turn", async () => {
    let fired = 0;
    armWallInstant(Date.now() - 1000, () => fired++, "schedule");
    expect(fired).toBe(0);
    await wait(10);
    expect(fired).toBe(1);
  });

  test("cancel stops it", async () => {
    let fired = 0;
    const cancel = armWallInstant(Date.now() + 20, () => fired++, "schedule");
    cancel();
    await wait(60);
    expect(fired).toBe(0);
  });
});
