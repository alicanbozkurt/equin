import { describe, expect, test } from "bun:test";
import {
  AGENT_SOCKET_PARAM,
  agentOriginHeaders,
  parseRequestClientKey,
  requestClientKey,
} from "./origin";

describe("request client key", () => {
  test("an agent request keys by its source, and reads back", () => {
    const req = new Request("http://x/", {
      headers: agentOriginHeaders("e2e:surface-shots"),
    });
    expect(requestClientKey(req)).toBe("agent:e2e:surface-shots");
    expect(parseRequestClientKey(requestClientKey(req))).toEqual({
      kind: "agent",
      source: "e2e:surface-shots",
    });
  });

  test("an unmarked request is `user`", () => {
    const key = requestClientKey(new Request("http://x/"));
    expect(key).toBe("user");
    expect(parseRequestClientKey(key)).toEqual({ kind: "user" });
  });

  test("a socket dialed with the page's agent mark keys by it", () => {
    const req = new Request(
      `http://x/ws/notifications?${AGENT_SOCKET_PARAM}=e2e%3Asurface-shots`,
    );
    expect(requestClientKey(req)).toBe("agent:e2e:surface-shots");
  });

  test("any other key is refused", () => {
    expect(() => parseRequestClientKey("bogus")).toThrow(
      /not a request client key/,
    );
  });
});
