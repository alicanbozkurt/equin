import { describe, expect, test } from "bun:test";
import { folderCandidate, holdsName } from "./candidate";

const ROOT = "/srv/checkout";

describe("folderCandidate", () => {
  test("a rooted path starts from / and names its first segment", () => {
    expect(folderCandidate("/about/tips", ROOT)).toEqual({
      path: "/about/tips",
      base: "/",
      head: "about",
    });
    expect(folderCandidate("/tmp/", undefined)?.head).toBe("tmp");
  });

  test("a ~ path starts from ~", () => {
    expect(folderCandidate("~/Downloads/showcase/", undefined)).toEqual({
      path: "~/Downloads/showcase/",
      base: "~",
      head: "Downloads",
    });
  });

  test("a relative path starts from the checkout root", () => {
    expect(folderCandidate("origin/main", ROOT)).toEqual({
      path: `${ROOT}/origin/main`,
      base: ROOT,
      head: "origin",
    });
    expect(folderCandidate("@equin/pg-client", ROOT)?.head).toBe("@equin");
  });

  test("a relative path with no checkout has no candidate", () => {
    expect(folderCandidate("plugins/apps", undefined)).toBeNull();
  });

  test("no name to look up: the base itself, . and ..", () => {
    expect(folderCandidate("/", ROOT)?.head).toBeNull();
    expect(folderCandidate("./plugins", ROOT)?.head).toBeNull();
    expect(folderCandidate("../other", ROOT)?.head).toBeNull();
  });
});

describe("holdsName", () => {
  const root = [{ name: "Users" }, { name: "tmp" }, { name: "private" }];
  test("a name the folder holds, case aside", () => {
    expect(holdsName(root, "tmp")).toBe(true);
    expect(holdsName(root, "users")).toBe(true);
  });
  test("a name the folder holds, accent encoding aside", () => {
    const home = [{ name: "Re\u0301sume\u0301" }];
    expect(holdsName(home, "R\u00e9sum\u00e9")).toBe(true);
  });
  test("a website route is not on the disk", () => {
    expect(holdsName(root, "about")).toBe(false);
  });
});
