import { describe, expect, test } from "bun:test";
import { FILE_TEXT_MAX_BYTES } from "../../core";
import { assetBytesState, assetTextState } from "./asset-reads";

function ready(bytes: Uint8Array) {
  return { kind: "ready", bytes: bytes.buffer as ArrayBuffer } as const;
}

describe("assetTextState", () => {
  test("decodes UTF-8", () => {
    expect(assetTextState(ready(new TextEncoder().encode("héllo")))).toEqual({
      kind: "ok",
      content: "héllo",
    });
  });

  test("a NUL early on is binary", () => {
    expect(assetTextState(ready(new Uint8Array([104, 0, 105])))).toEqual({
      kind: "unavailable",
      reason: "binary",
    });
  });

  test("over the text cap is too large", () => {
    expect(
      assetTextState(ready(new Uint8Array(FILE_TEXT_MAX_BYTES + 1).fill(97))),
    ).toEqual({ kind: "unavailable", reason: "too-large" });
  });

  test("a 404 is missing, other failures are errors", () => {
    expect(
      assetTextState({ kind: "error", message: "gone", status: 404 }),
    ).toEqual({ kind: "unavailable", reason: "missing" });
    expect(
      assetTextState({ kind: "error", message: "provider down", status: 503 }),
    ).toEqual({ kind: "error", message: "provider down" });
  });
});

describe("assetBytesState", () => {
  test("a host without the route is unavailable, with its message", () => {
    expect(assetBytesState({ kind: "unavailable", message: "needs" })).toEqual({
      kind: "unavailable",
      reason: "unavailable",
      message: "needs",
    });
  });
});
