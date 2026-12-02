import { expect, mock, test } from "bun:test";
import type { NamedTagNode } from "@plugins/tag-tree/plugins/engine/core";
import { applyCreate, applyRename, planNameEntry } from "./name-entry";
import type { TagPickerWrites } from "./types";

const node = (
  id: string,
  name: string,
  parentId: string | null,
  rank = "a0",
): NamedTagNode => ({
  id,
  name,
  parentId,
  rank,
  color: null,
  childColors: null,
});

// yy ▸ old; xxx (a root); work ▸ a ▸ b; a legacy root named "x/y"
const TAGS = [
  node("yy", "yy", null, "a0"),
  node("old", "old", "yy"),
  node("xxx", "xxx", null, "a1"),
  node("work", "work", null, "a2"),
  node("a", "a", "work"),
  node("b", "b", "a"),
  node("legacy", "x/y", null, "a3"),
];
const tag = (id: string) => TAGS.find((t) => t.id === id)!;
const plan = (text: string, renaming: string | null, parentId: string | null) =>
  planNameEntry(text, {
    tags: TAGS,
    renaming: renaming === null ? null : tag(renaming),
    parentId,
    noun: "label",
  });

function writes(): TagPickerWrites {
  let n = 0;
  return {
    create: mock(() => Promise.resolve({ id: `made${++n}` })),
    createPath: mock(() => Promise.resolve({ id: "path" })),
    update: mock(() => Promise.resolve()),
    move: mock(() => Promise.resolve()),
    remove: mock(() => Promise.resolve()),
  };
}
const ok = (e: ReturnType<typeof plan>) => {
  if (e.kind !== "ok") throw new Error(`planned ${e.kind}`);
  return e;
};

test("a plain rename stays in place; blank or unchanged is nothing", () => {
  expect(plan("zzz", "xxx", null)).toEqual({
    kind: "ok",
    name: "zzz",
    parentId: null,
    create: [],
    moves: false,
    hint: null,
  });
  expect(plan("  ", "xxx", null).kind).toBe("none");
  expect(plan("xxx", "xxx", null).kind).toBe("none");
});

test("a legacy name holding a / is never re-read as a path when left as it is (Escape, blur)", () => {
  expect(plan("x/y", "legacy", null).kind).toBe("none");
  expect(plan(" x/y ", "legacy", null).kind).toBe("none");
});

test("renaming xxx to yy/xxx nests it under the existing yy (reused, not duplicated)", async () => {
  const entry = ok(plan("yy/xxx", "xxx", null));
  expect(entry).toEqual({
    kind: "ok",
    name: "xxx",
    parentId: "yy",
    create: [],
    moves: true,
    hint: "Goes in yy",
  });
  const w = writes();
  await applyRename(tag("xxx"), entry, w);
  expect(w.create).not.toHaveBeenCalled();
  expect(w.update).not.toHaveBeenCalled();
  expect(w.move).toHaveBeenCalledWith("xxx", {
    parentId: "yy",
    targetId: null,
    zone: "after",
  });
});

test("missing levels are made one under the next, then the tag renamed where it is, then moved", async () => {
  const entry = ok(plan("new / deeper / renamed", "xxx", null));
  expect(entry).toMatchObject({
    parentId: null,
    create: ["new", "deeper"],
    hint: "Goes in new / deeper — creates new / deeper",
  });
  const w = writes();
  const order: string[] = [];
  for (const k of ["create", "update", "move"] as const) {
    const f = w[k] as ReturnType<typeof mock>;
    const impl = f.getMockImplementation()!;
    f.mockImplementation((...args: unknown[]) => {
      order.push(k);
      return (impl as (...a: unknown[]) => unknown)(...args);
    });
  }
  await applyRename(tag("xxx"), entry, w);
  expect(w.create).toHaveBeenNthCalledWith(1, { name: "new", parentId: null });
  expect(w.create).toHaveBeenNthCalledWith(2, {
    name: "deeper",
    parentId: "made1",
  });
  expect(w.update).toHaveBeenCalledWith("xxx", { name: "renamed" });
  expect(w.move).toHaveBeenCalledWith("xxx", {
    parentId: "made2",
    targetId: null,
    zone: "after",
  });
  expect(order).toEqual(["create", "create", "update", "move"]);
});

test("a path starts at the tag's own parent: work/a/b renamed to c/b lands in work/a/c", () => {
  expect(plan("c/b", "b", "a")).toEqual({
    kind: "ok",
    name: "b",
    parentId: "a",
    create: ["c"],
    moves: true,
    hint: "Goes in work / a / c — creates c",
  });
});

test("refused in the field: a name taken where it lands or where it is, a tag inside itself", () => {
  expect(plan("yy", "xxx", null)).toEqual({
    kind: "invalid",
    reason: "“yy” already exists at the top level",
  });
  expect(plan("yy/OLD", "xxx", null)).toEqual({
    kind: "invalid",
    reason: "“OLD” already exists in yy",
  });
  // Renamed where it is first: "work" is a sibling there.
  expect(plan("yy/work", "xxx", null)).toEqual({
    kind: "invalid",
    reason: "“work” is taken where it is now: rename it in two steps",
  });
  expect(plan("xxx/inner", "xxx", null)).toEqual({
    kind: "invalid",
    reason: "A label can't go inside itself",
  });
  // A rename to its own name in another case is its own.
  expect(plan("XXX", "xxx", null).kind).toBe("ok");
});

test("an orphan (its parent not in the tree) is a root: a plain rename never moves it", async () => {
  const orphan = node("o", "orphan", "gone");
  const tags = [...TAGS, orphan];
  const entry = planNameEntry("renamed", {
    tags,
    renaming: orphan,
    parentId: "gone",
    noun: "label",
  });
  expect(entry).toMatchObject({ kind: "ok", parentId: null, moves: false });
  const w = writes();
  await applyRename(orphan, ok(entry), w);
  expect(w.move).not.toHaveBeenCalled();
  expect(
    planNameEntry("yy/orphan", {
      tags,
      renaming: orphan,
      parentId: "gone",
      noun: "label",
    }),
  ).toMatchObject({ kind: "ok", parentId: "yy", create: [], moves: true });
});

test("a new tag's path is made under the draft's parent", async () => {
  const entry = ok(plan("p/q", null, "work"));
  const w = writes();
  await applyCreate(entry, w);
  expect(w.create).toHaveBeenNthCalledWith(1, { name: "p", parentId: "work" });
  expect(w.create).toHaveBeenNthCalledWith(2, { name: "q", parentId: "made1" });
  expect(plan("a", null, "work")).toEqual({
    kind: "invalid",
    reason: "“a” already exists in work",
  });
});
