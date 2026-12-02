// The stats strip names rows by content identity, so an older page landing
// above them renames none (report-1796148662-i3guq8: by position, every landing
// re-resolved every row). A key can name two rows — a background tool call and
// its task-notification share `tool:<id>` — and each must stay its own row, or
// the reading position jumps to the notification while the call is on screen.

import { describe, expect, it } from "vitest";
import type { JsonlEvent } from "@plugins/conversations/plugins/transcript-source/core";
import { resolveRowId, rowIds } from "../components/row-ids";

// eventKey reads only these fields.
const call = (id: string) =>
  ({
    kind: "tool-call",
    toolUseId: id,
    at: "2026-12-01T18:00:00.000Z",
  }) as unknown as JsonlEvent;
const notification = (id: string) =>
  ({
    kind: "task-notification",
    toolUseId: id,
    at: "2026-12-01T18:05:00.000Z",
  }) as unknown as JsonlEvent;
const text = (at: string) =>
  ({ kind: "assistant-text", at }) as unknown as JsonlEvent;

function drawn(keys: string[]): HTMLElement {
  const root = document.createElement("div");
  for (const key of keys) {
    const row = document.createElement("div");
    row.dataset.eventKey = key;
    root.append(row);
  }
  return root;
}

describe("rowIds", () => {
  it("keeps a row's id when older rows land above it", () => {
    const later = [text("b"), call("x")];
    const ids = rowIds(later);
    expect(rowIds([text("a"), ...later]).slice(1)).toEqual(ids);
  });

  it("gives a tool call and its notification distinct ids, each resolving to its own row", () => {
    const visible = [call("x"), text("a"), notification("x")];
    const ids = rowIds(visible);
    expect(new Set(ids).size).toBe(3);
    const root = drawn(["tool:x", "assistant-text:a", "tool:x"]);
    const rows = [...root.children];
    expect(ids.map((id) => resolveRowId(root, id))).toEqual(rows);
  });

  it("resolves an id whose row is not drawn to null", () => {
    const [, second] = rowIds([call("x"), notification("x")]);
    expect(resolveRowId(drawn(["tool:x"]), second!)).toBeNull();
  });
});
