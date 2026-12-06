import { describe, expect, it } from "bun:test";
import { avatarColor, initials } from "./initials";

describe("a face while no picture is known", () => {
  it("up to two initials, else the address's first letter", () => {
    expect(initials("Maya Chen", "maya@x.com")).toBe("MC");
    expect(initials(null, "maya@x.com")).toBe("M");
  });
  it("never a glyph a display name starts with", () => {
    expect(initials("🔗 HyperTextes", "h@kessel.media")).toBe("H");
  });
  it("gives one name one colour", () => {
    expect(avatarColor("Maya Chen")).toBe(avatarColor("Maya Chen"));
  });
});
