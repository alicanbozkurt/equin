import { describe, expect, test } from "bun:test";
import { handleImage, servedType } from "./image";
import { sniffImageType } from "./sniff";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0]);
const JPEG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10]);
const GIF = new TextEncoder().encode("GIF89a\x01\x00\x01\x00");
const JSON_ERROR = new TextEncoder().encode('{"error":"expired"}');

describe("sniffImageType", () => {
  test("names the raster formats by their signature", () => {
    expect(sniffImageType(PNG)).toBe("image/png");
    expect(sniffImageType(JPEG)).toBe("image/jpeg");
    expect(sniffImageType(GIF)).toBe("image/gif");
    expect(
      sniffImageType(new TextEncoder().encode("RIFF\0\0\0\0WEBPVP8 ")),
    ).toBe("image/webp");
  });

  test("no image: JSON, HTML, SVG, empty", () => {
    expect(sniffImageType(JSON_ERROR)).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("<html>"))).toBeNull();
    expect(sniffImageType(new TextEncoder().encode("<svg/>"))).toBeNull();
    expect(sniffImageType(new Uint8Array())).toBeNull();
  });
});

describe("servedType", () => {
  test("a declared image type is served as declared", () => {
    expect(servedType("image/png", JSON_ERROR)).toBe("image/png");
  });

  test("an image sent as octet-stream or with no type is served as what its bytes are", () => {
    expect(servedType("application/octet-stream", PNG)).toBe("image/png");
    expect(servedType(null, JPEG)).toBe("image/jpeg");
  });

  test("a JSON error body is no image", () => {
    expect(servedType("application/json", JSON_ERROR)).toBeNull();
    expect(servedType(null, JSON_ERROR)).toBeNull();
  });
});

describe("handleImage", () => {
  test("an unsigned URL answers 403 with the broken-image box, the reason in its title", async () => {
    const res = await handleImage(
      new Request("http://x/api/mail/image/nope?u=https://a.example/1.png"),
      { sig: "nope" },
    );
    expect(res.status).toBe(403);
    expect(res.headers.get("content-type")).toBe("image/svg+xml");
    const body = await res.text();
    expect(body).toStartWith("<svg");
    expect(body).toContain("&quot;reason&quot;:&quot;unsigned&quot;");
  });
});

describe("sniffImageType (BMP)", () => {
  test("a text body starting with BM is no image", () => {
    expect(
      sniffImageType(
        new TextEncoder().encode("BMW recall notice: your vehicle is affected"),
      ),
    ).toBeNull();
  });
});
