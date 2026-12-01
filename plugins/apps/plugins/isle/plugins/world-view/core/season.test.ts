import { describe, expect, test } from "bun:test";
import { snowSeasonAt, snowSettingOf } from "./season";

describe("snowSeasonAt", () => {
  test("snow lies all of December, and stops on 1 January", () => {
    const s = snowSeasonAt(new Date(2026, 11, 1, 0, 0, 0));
    expect(s.snow).toBe(true);
    expect(s.next).toEqual(new Date(2027, 0, 1));
    expect(snowSeasonAt(new Date(2026, 11, 31, 23, 59)).snow).toBe(true);
  });

  test("the rest of the year it waits for 1 December", () => {
    const s = snowSeasonAt(new Date(2026, 10, 30, 23, 59));
    expect(s.snow).toBe(false);
    expect(s.next).toEqual(new Date(2026, 11, 1));
    expect(snowSeasonAt(new Date(2027, 0, 1)).next).toEqual(
      new Date(2027, 11, 1),
    );
  });

  test("an unknown setting is refused", () => {
    expect(snowSettingOf("on")).toBe("on");
    expect(() => snowSettingOf("sleet")).toThrow();
  });
});
