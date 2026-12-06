import { describe, expect, test } from "bun:test";
import { addContactPhotos, personPhoto, photoUrlAtSize } from "./people";

describe("personPhoto", () => {
  test("Google's lettered default is no photo", () => {
    expect(
      personPhoto({ photos: [{ url: "https://lh3/x=s100", default: true }] }),
    ).toBeNull();
    expect(personPhoto({})).toBeNull();
  });

  test("the primary own photo first", () => {
    expect(
      personPhoto({
        photos: [
          { url: "https://lh3/a" },
          { url: "https://lh3/b", metadata: { primary: true } },
          { url: "https://lh3/c", default: true, metadata: { primary: true } },
        ],
      }),
    ).toBe("https://lh3/b");
  });
});

describe("addContactPhotos", () => {
  test("every address of a person with a photo, lowercased; the first person's photo wins", () => {
    const index = new Map<string, string>();
    addContactPhotos(index, [
      {
        emailAddresses: [
          { value: "Ana@Example.com" },
          { value: "ana@work.io" },
        ],
        photos: [{ url: "https://lh3/ana" }],
      },
      { emailAddresses: [{ value: "bo@x.com" }] },
      {
        emailAddresses: [{ value: "x" }],
        photos: [{ url: "https://lh3/x" }],
      },
    ]);
    addContactPhotos(index, [
      {
        emailAddresses: [{ value: "ana@example.com" }],
        photos: [{ url: "https://lh3/other" }],
      },
    ]);
    expect([...index]).toEqual([
      ["ana@example.com", "https://lh3/ana"],
      ["ana@work.io", "https://lh3/ana"],
    ]);
  });
});

describe("photoUrlAtSize", () => {
  test("rewrites Google's size suffix, keeping its options", () => {
    expect(
      photoUrlAtSize("https://lh3.googleusercontent.com/a/X=s100", 96),
    ).toBe("https://lh3.googleusercontent.com/a/X=s96");
    expect(
      photoUrlAtSize("https://lh3.googleusercontent.com/cm/Y=s100-p-k", 96),
    ).toBe("https://lh3.googleusercontent.com/cm/Y=s96-p-k");
    expect(photoUrlAtSize("https://example.com/photo.jpg", 96)).toBe(
      "https://example.com/photo.jpg",
    );
  });
});
