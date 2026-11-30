import { describe, expect, test } from "bun:test";
import {
  attachedMessageId,
  attachedMessageParent,
  isAttachedMessage,
} from "./attached";

describe("attached messages", () => {
  test("an attached message's id names its outer message and part", () => {
    const id = attachedMessageId("msg-1", "2");
    expect(attachedMessageParent(id)).toEqual({
      messageId: "msg-1",
      partId: "2",
    });
    expect(attachedMessageParent(attachedMessageId(id, "0"))).toEqual({
      messageId: id,
      partId: "0",
    });
    expect(attachedMessageParent("msg-1")).toBeNull();
  });

  test("a message type or an .eml name is a message", () => {
    expect(
      isAttachedMessage({ mimeType: "message/rfc822", filename: "" }),
    ).toBe(true);
    expect(
      isAttachedMessage({
        mimeType: "application/octet-stream",
        filename: "Fwd.eml",
      }),
    ).toBe(true);
    expect(
      isAttachedMessage({ mimeType: "application/pdf", filename: "a.eml" }),
    ).toBe(false);
  });
});
