import { expect, test } from "bun:test";
import { globPaths, pathspecToRegex } from "./pathspec";

const PATHS = ["README.md", "a.ts", "src/x/b.ts", "src/x/c.tsx", "go/main.go"];

const sel = (pathspec: string) =>
  PATHS.filter((p) => pathspecToRegex(pathspec).test(p));

test("every spelling of the whole tree matches every path", () => {
  for (const spec of [".", "./", "", ":/", ":(top)", ":(top)."]) {
    expect(sel(spec)).toEqual(PATHS);
  }
});

test("a leading ./ is the repo-relative path", () => {
  expect(sel("./src")).toEqual(["src/x/b.ts", "src/x/c.tsx"]);
  expect(sel("./src/**/*.ts")).toEqual(["src/x/b.ts"]);
});

test("a spelling the translator cannot read fails safe: the whole tree", () => {
  for (const spec of [
    ":!a.ts",
    ":^a.ts",
    ":(exclude)a.ts",
    ":(icase)A.TS",
    "src/../a.ts",
    "[]a].ts",
  ]) {
    expect(sel(spec)).toEqual(PATHS);
  }
});

test("understood spellings still narrow", () => {
  expect(sel("*.ts")).toEqual(["a.ts", "src/x/b.ts"]);
  expect(sel(":(glob)src/**/*.tsx")).toEqual(["src/x/c.tsx"]);
  expect(sel("src/")).toEqual(["src/x/b.ts", "src/x/c.tsx"]);
  expect(sel("go")).toEqual(["go/main.go"]);
});

test("git's negated class [!…] excludes its members", () => {
  expect(sel("[!a]*.ts")).toEqual(["src/x/b.ts"]);
});

test("globPaths reads . as the whole tree", () => {
  expect(globPaths([...PATHS].sort(), ".")).toEqual([...PATHS].sort());
});

// Each spelling below selects, in git, a file the old translation missed.
test("spellings git also matches literally, or the translator cannot read, are never narrower than git", () => {
  const paths = ["a[b].ts", "a/c.ts", "src/x.ts", "z.ts"];
  const pick = (spec: string) =>
    paths.filter((p) => pathspecToRegex(spec).test(p));
  expect(pick(":(literal)a[b].ts")).toEqual(["a[b].ts"]);
  expect(pick("a[b].ts")).toContain("a[b].ts");
  expect(pick(":(glob)a\\[b].ts")).toEqual(paths);
  expect(pick("[[:alpha:]]/*.ts")).toEqual(paths);
  expect(pick(".//src")).toEqual(["src/x.ts"]);
});

test("a class that does not compile is the whole tree, not a throw", () => {
  expect(() => pathspecToRegex("[z-a].ts")).not.toThrow();
  expect(pathspecToRegex("[z-a].ts").test("anything")).toBe(true);
  expect(pathspecToRegex("[!z-a].ts").test("anything")).toBe(true);
});
