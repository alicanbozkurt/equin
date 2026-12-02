import { expect, test } from "bun:test";
import { placeNames, type NameCandidate } from "./names";
import type { HitBox } from "./plan";

const mark = (id: string, left: number, z = 1): HitBox => ({
  id,
  left,
  top: 0,
  width: 20,
  height: 30,
  z,
});
const name = (id: string, left: number, z = 1): NameCandidate => ({
  id,
  left: left + 22,
  top: 5,
  width: 60,
  height: 14,
  z,
});

test("a name beside its own pin, with room, is kept", () => {
  expect(placeNames([name("a", 0)], [mark("a", 0)])).toEqual(new Set(["a"]));
});

test("of two overlapping names, the higher pin's wins", () => {
  const kept = placeNames(
    [name("a", 0, 1), name("b", 30, 5)],
    [mark("a", 0, 1), mark("b", 200, 5)],
  );
  expect(kept).toEqual(new Set(["b"]));
});

test("a name that would cover another pin is left out", () => {
  // b's mark sits where a's name would run.
  const kept = placeNames([name("a", 0)], [mark("a", 0), mark("b", 40)]);
  expect(kept.size).toBe(0);
});

test("names far apart are all kept", () => {
  const kept = placeNames(
    [name("a", 0), name("b", 300)],
    [mark("a", 0), mark("b", 300)],
  );
  expect(kept).toEqual(new Set(["a", "b"]));
});
