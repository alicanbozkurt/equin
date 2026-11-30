import { expect, test } from "bun:test";
import { isStaleTokenAnswer } from "./lifecycle";

// A client's GIT_TRACE2_PERF lines around its fsmonitor query (shape as
// measured, 2026-11-30), with the query region's own time in `t_rel`.
function trace(queryS: number, trivial: boolean): string {
  return [
    `20:12:57.896109 fsmonitor-ipc.c:85           | d0 | main                     | region_enter |     |  0.061912 |           | fsm_client   | label:query`,
    `20:12:57.896128 fsmonitor-ipc.c:86           | d0 | main                     | data         |     |  0.061932 |  0.000020 | fsm_client   | ..query/command:builtin:0.12454.20261130T191220.211290Z:0`,
    `20:12:58.626163 fsmonitor-ipc.c:99           | d0 | main                     | data         |     |  0.791966 |  0.730054 | fsm_client   | ..query/response-length:42`,
    `20:12:58.626175 fsmonitor-ipc.c:136          | d0 | main                     | region_leave |     |  0.791978 |  ${queryS.toFixed(6)} | fsm_client   | label:query`,
    ...(trivial
      ? [
          `20:12:58.626190 fsmonitor.c:330              | d0 | main                     | data         |     |  0.792000 |  0.000010 | fsm_client   | query/trivial-response:1`,
        ]
      : []),
  ].join("\n");
}

test("a full answer is never a stale token", () => {
  expect(isStaleTokenAnswer(trace(0.02, false))).toBe(false);
  expect(isStaleTokenAnswer(trace(3, false))).toBe(false);
});

test("a trivial answer given at once is a stale token (a resync, a token the daemon did not issue)", () => {
  expect(isStaleTokenAnswer(trace(0.02, true))).toBe(true);
});

test("a trivial answer after the daemon's 1 s cookie wait is FSEvents behind: unknown, not read as stale", () => {
  expect(isStaleTokenAnswer(trace(1.0002, true))).toBe(false);
  expect(isStaleTokenAnswer(trace(1.4, true))).toBe(false);
});

test("a trivial answer with no query region in the trace is refused loudly", () => {
  expect(() =>
    isStaleTokenAnswer("x | fsm_client | query/trivial-response:1"),
  ).toThrow(/no fsm_client query region/);
});
