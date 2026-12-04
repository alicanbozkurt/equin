import { describe, expect, test } from "bun:test";
import { writeCallerOf } from "./principal";

function req(headers: Record<string, string>): Request {
  return new Request("http://equin.localhost/api/x", {
    method: "POST",
    headers,
  });
}

describe("writeCallerOf", () => {
  test("a page's fetch (fetch metadata) is a browser", () => {
    expect(writeCallerOf(req({ "sec-fetch-site": "same-origin" }))).toBe(
      "browser",
    );
  });
  test("curl, a script or the CLI (no metadata, no Origin) is a tool", () => {
    expect(writeCallerOf(req({ "user-agent": "curl/8.7.1" }))).toBe("tool");
  });
  test("an Origin without fetch metadata is unknown", () => {
    expect(writeCallerOf(req({ origin: "http://equin.localhost" }))).toBe(
      "unknown",
    );
  });
});
