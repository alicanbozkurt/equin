import { describe, expect, it } from "bun:test";
import {
  channelPlanKey,
  EMPTY_CHANNEL_PLAN,
  parseChannelPlan,
  rangeCovers,
} from "./channel-plan";

const note = (track: string, pitch: number, velocity: number) => ({
  track,
  pitch,
  velocity,
});

describe("channel plan", () => {
  it("plans one strip per routed track with its distinct pitches and velocity span", () => {
    const key = channelPlanKey(
      [
        note("rh", 64, 80),
        note("rh", 60, 100),
        note("lh", 36, 40),
        note("rh", 64, 70),
        note("drums", 38, 90),
      ],
      (t) => ({ rh: "piano", lh: "sf:33" })[t],
    );
    const plan = parseChannelPlan(key);
    expect([...plan.keys()].sort()).toEqual(["lh", "rh"]);
    expect(plan.get("rh")).toMatchObject({
      instrumentId: "piano",
      range: { pitches: [60, 64], velocities: [70, 100] },
    });
    expect(plan.get("lh")?.range).toEqual({
      pitches: [36],
      velocities: [40, 40],
    });
  });

  it("is the same key whatever the note order, and changes with a pitch", () => {
    const route = () => "piano";
    const a = channelPlanKey([note("t", 60, 80), note("t", 62, 80)], route);
    const b = channelPlanKey([note("t", 62, 80), note("t", 60, 80)], route);
    const transposed = channelPlanKey(
      [note("t", 61, 80), note("t", 63, 80)],
      route,
    );
    expect(a).toBe(b);
    expect(transposed).not.toBe(a);
  });

  it("round-trips ids holding the separators", () => {
    const track = "a|b\nc,d";
    const plan = parseChannelPlan(
      channelPlanKey([note(track, 60, 80)], () => "x|y"),
    );
    expect(plan.get(track)?.instrumentId).toBe("x|y");
  });

  it("plans nothing for no notes", () => {
    expect(channelPlanKey([], () => "piano")).toBe(EMPTY_CHANNEL_PLAN);
    expect(parseChannelPlan(EMPTY_CHANNEL_PLAN).size).toBe(0);
  });
});

describe("rangeCovers", () => {
  const r = (pitches: number[] | "any", low: number, high: number) => ({
    pitches,
    velocities: [low, high] as const,
  });
  it("covers a subset of its pitches within its velocities", () => {
    expect(rangeCovers(r([60, 62, 64], 40, 100), r([62], 50, 90))).toBe(true);
    expect(rangeCovers(r("any", 90, 90), r([30, 100], 90, 90))).toBe(true);
  });
  it("does not cover a new pitch, a wider velocity or any key", () => {
    expect(rangeCovers(r([60, 62], 40, 100), r([61], 50, 90))).toBe(false);
    expect(rangeCovers(r([60], 40, 100), r([60], 30, 90))).toBe(false);
    expect(rangeCovers(r([60], 1, 127), r("any", 50, 60))).toBe(false);
  });
});
