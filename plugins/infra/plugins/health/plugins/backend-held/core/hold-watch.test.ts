import { describe, expect, test } from "bun:test";
import { HOLD_WATCH_HEADER, readHoldWatch } from "./hold-watch";

const marked = { [HOLD_WATCH_HEADER]: "1" };

describe("readHoldWatch", () => {
  test("a held answer carries its reason", async () => {
    const res = new Response(
      JSON.stringify({ held: true, reason: "Migrating PostgreSQL 18 → 19" }),
      {
        status: 200,
        headers: { ...marked, "Content-Type": "application/json" },
      },
    );
    expect(await readHoldWatch(res)).toEqual({
      kind: "changed",
      hold: { held: true, reason: "Migrating PostgreSQL 18 → 19" },
    });
  });

  test("a released answer", async () => {
    const res = new Response(JSON.stringify({ held: false }), {
      status: 200,
      headers: marked,
    });
    expect(await readHoldWatch(res)).toEqual({
      kind: "changed",
      hold: { held: false },
    });
  });

  test("204 is a wait that ran out", async () => {
    const res = new Response(null, { status: 204, headers: marked });
    expect(await readHoldWatch(res)).toEqual({ kind: "unchanged" });
  });

  test("an answer without the echo is an older gateway: the shell, or the held page", async () => {
    const shell = new Response("<html>spa-shell</html>", { status: 200 });
    const heldPage = new Response("<!doctype html>…", { status: 503 });
    expect(await readHoldWatch(shell)).toEqual({ kind: "unsupported" });
    expect(await readHoldWatch(heldPage)).toEqual({ kind: "unsupported" });
  });

  test("a refusal from a gateway that speaks the watch is thrown", () => {
    const res = new Response("X-Equin-Hold-Watch must be free or held", {
      status: 400,
      headers: marked,
    });
    expect(readHoldWatch(res)).rejects.toThrow(/HTTP 400/);
  });

  test("held with no reason is thrown", () => {
    const res = new Response(JSON.stringify({ held: true }), {
      status: 200,
      headers: marked,
    });
    expect(readHoldWatch(res)).rejects.toThrow(/no reason/);
  });
});
