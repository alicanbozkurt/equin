import { describe, expect, test } from "bun:test";
import { attachmentType } from "./attachment-type";

describe("attachmentType", () => {
  test("a declared type stands", () => {
    expect(attachmentType({ mimeType: "image/png", filename: "x.pdf" })).toBe(
      "image/png",
    );
  });

  test("a generic or missing type reads the file name", () => {
    expect(
      attachmentType({
        mimeType: "application/octet-stream",
        filename: "Ticket.PDF",
      }),
    ).toBe("application/pdf");
    expect(attachmentType({ mimeType: "", filename: "a.png" })).toBe(
      "image/png",
    );
  });

  test("a generic type with an unknown name stays bytes", () => {
    expect(
      attachmentType({
        mimeType: "application/octet-stream",
        filename: "a.bin",
      }),
    ).toBe("application/octet-stream");
  });
});
