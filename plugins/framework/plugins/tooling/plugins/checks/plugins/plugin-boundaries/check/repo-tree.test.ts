import { expect, test } from "bun:test";
import { holdsRuntimeCode, repoTree } from "./repo-tree";

test("a runtime folder holding only its testing barrel holds no runtime code", () => {
  const repo = repoTree([
    "tree/a/server/testing/index.ts",
    "tree/b/server/index.ts",
    "tree/c/server/internal/x.ts",
    "tree/c/server/testing/index.ts",
    "tree/d/server/README.md",
  ]);
  expect(holdsRuntimeCode(repo, "tree/a/server")).toBe(false);
  expect(holdsRuntimeCode(repo, "tree/b/server")).toBe(true);
  expect(holdsRuntimeCode(repo, "tree/c/server")).toBe(true);
  expect(holdsRuntimeCode(repo, "tree/d/server")).toBe(false);
});

test("holdsTsFile answers for the folder itself, not its subfolders", () => {
  const repo = repoTree(["tree/a/server/testing/index.ts"]);
  expect(repo.holdsTsFile("tree/a/server/testing")).toBe(true);
  expect(repo.holdsTsFile("tree/a/server")).toBe(false);
  expect(repo.containsTsFiles("tree/a/server")).toBe(true);
});
