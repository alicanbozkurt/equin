// What a remote image's bytes are, read from their signature. Many image
// hosts (object stores, mailing-list CDNs) label real images
// `application/octet-stream` or send no type at all, so the declared type
// alone refuses images the sender's mail client draws. Only raster formats
// are recognised: an SVG is a document, never sniffed into an image.

const ascii = (b: Uint8Array, at: number, s: string) =>
  b.length >= at + s.length &&
  [...s].every((c, k) => b[at + k] === c.charCodeAt(0));

/** The image type `bytes` begin with, or `null` when they are no image this proxy serves. */
export function sniffImageType(bytes: Uint8Array): string | null {
  const b = bytes;
  if (b.length >= 8 && b[0] === 0x89 && ascii(b, 1, "PNG\r\n\x1a\n")) {
    return "image/png";
  }
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return "image/jpeg";
  }
  if (ascii(b, 0, "GIF87a") || ascii(b, 0, "GIF89a")) return "image/gif";
  if (ascii(b, 0, "RIFF") && ascii(b, 8, "WEBP")) return "image/webp";
  // BMP: its four reserved header bytes are zero (a text body starting "BM" is not).
  if (
    ascii(b, 0, "BM") &&
    b.length >= 26 &&
    b[6] === 0 &&
    b[7] === 0 &&
    b[8] === 0 &&
    b[9] === 0
  ) {
    return "image/bmp";
  }
  if (
    b.length >= 6 &&
    b[0] === 0 &&
    b[1] === 0 &&
    b[2] === 1 &&
    b[3] === 0 &&
    (b[4]! > 0 || b[5]! > 0)
  ) {
    return "image/x-icon";
  }
  // ISO-BMFF: a `ftyp` box naming an AVIF brand.
  if (ascii(b, 4, "ftyp") && (ascii(b, 8, "avif") || ascii(b, 8, "avis"))) {
    return "image/avif";
  }
  return null;
}
