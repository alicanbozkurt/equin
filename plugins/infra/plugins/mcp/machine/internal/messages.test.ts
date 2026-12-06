import { describe, expect, test } from "bun:test";
import { isListenOnly } from "./messages";

const listen = {
  jsonrpc: "2.0",
  id: "listen:0",
  method: "subscriptions/listen",
};
const call = { jsonrpc: "2.0", id: 1, method: "tools/call" };

describe("isListenOnly", () => {
  test("a lone listen request, or a batch of them, is listen-only", () => {
    expect(isListenOnly([listen])).toBe(true);
    expect(isListenOnly([listen, { ...listen, id: "listen:1" }])).toBe(true);
  });

  test("a batch holding anything else is bounded by it, and an empty body is no listen", () => {
    expect(isListenOnly([listen, call])).toBe(false);
    expect(isListenOnly([call])).toBe(false);
    expect(isListenOnly([])).toBe(false);
  });
});
