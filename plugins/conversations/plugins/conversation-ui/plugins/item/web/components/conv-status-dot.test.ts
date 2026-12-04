import { describe, expect, it } from "bun:test";
import { convStatusWords } from "./conv-status-dot";

describe("convStatusWords", () => {
  it("says each status the dot paints", () => {
    const at = (status: Parameters<typeof convStatusWords>[0]["status"]) =>
      convStatusWords({ status, statusUnverifiedSince: null });
    expect(at("working")).toBe("running");
    expect(at("waiting")).toBe("waiting on you");
    expect(at("starting")).toBe("starting");
    expect(at("gone")).toBe("disconnected");
    expect(at("done")).toBe("closed");
  });

  it("never claims an unverified status, except a final one", () => {
    const since = new Date(0);
    expect(
      convStatusWords({ status: "working", statusUnverifiedSince: since }),
    ).toBe("status unknown");
    expect(
      convStatusWords({ status: "done", statusUnverifiedSince: since }),
    ).toBe("closed");
  });
});
