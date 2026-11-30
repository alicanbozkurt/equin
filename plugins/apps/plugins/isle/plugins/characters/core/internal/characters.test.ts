import { describe, expect, test } from "bun:test";
import {
  boxWithin,
  paintedExtent,
} from "@plugins/apps/plugins/isle/plugins/buildings/core/testing";
import {
  CHARACTER_BOX,
  IDLE_FRAMES,
  WALK_FRAMES,
  characterFrame,
  walkCycle,
  createTurnTracker,
  poseKey,
  type CharacterPose,
  type CharacterView,
} from "./frame";
import {
  cycleLength,
  gait,
  JOG_PACE,
  LEG,
  paceOf,
  STRIDE,
  STROLL_SPEED,
} from "./gait";
import { LOOK_NAMES, LOOKS } from "./looks";
import { paintCharacterPose, paintCharacterShadow } from "./paint";

const BOX = [
  -CHARACTER_BOX.ox,
  -CHARACTER_BOX.oy,
  CHARACTER_BOX.w - CHARACTER_BOX.ox,
  CHARACTER_BOX.h - CHARACTER_BOX.oy,
] as const;

describe("characterFrame", () => {
  test("is deterministic", () => {
    const s = {
      look: "villager2",
      facing: 0.3,
      walking: false,
      t: 12.34,
    } as const;
    expect(characterFrame(s)).toEqual(characterFrame(s));
  });

  test("idle toward the viewer by default", () => {
    const f = characterFrame({ look: "hero", walking: false, t: 0 });
    expect(f.from).toBeNull();
    expect(f.to.pose.view).toBe("front");
    expect(f.to.pose.mode).toBe("idle");
    expect(f.to.flip).toBe(false);
    expect(f.to.alpha).toBe(1);
  });

  test("walking right picks the walk frame from phase / STRIDE", () => {
    // hero: h 0.9, stride 1 -> one cycle every STRIDE * 0.9 px
    const cycle = STRIDE * 0.9;
    const at = (phase: number) =>
      characterFrame({ look: "hero", facing: 0, walking: true, t: 0, phase })
        .to;
    expect(at(0).pose).toMatchObject({ view: "side", mode: "walk", frame: 0 });
    expect(at(0).flip).toBe(false);
    expect(at(cycle / 2).pose.frame).toBe(WALK_FRAMES / 2);
    expect(at(cycle * 1.25).pose.frame).toBe(WALK_FRAMES / 4);
    expect(at(-cycle * 0.25).pose.frame).toBe((WALK_FRAMES * 3) / 4);
  });

  test("the elder's shorter stride lengthens his cycle", () => {
    const cycle = STRIDE * 0.94 * 0.75;
    const f = characterFrame({
      look: "villager3",
      facing: 0,
      walking: true,
      t: 0,
      phase: cycle / 2,
    });
    expect(f.to.pose.frame).toBe(WALK_FRAMES / 2);
  });

  test("a faster pace lengthens the stride, keeping the cadence near a stroll's", () => {
    const stroll = walkCycle("hero", STROLL_SPEED);
    expect(stroll).toBeCloseTo(STRIDE * 0.9);
    // never shorter than the stroll's, however slow
    expect(walkCycle("hero", 10)).toBe(stroll);
    // the hero at 96 px/s: cycles a second stay within a brisk walk
    const hz = (sp: number) => sp / walkCycle("hero", sp);
    expect(hz(96)).toBeGreaterThan(hz(STROLL_SPEED));
    expect(hz(96)).toBeLessThan(2.5);
    const f = characterFrame({
      look: "hero",
      facing: 0,
      walking: true,
      t: 0,
      speed: 96,
      phase: walkCycle("hero", 96) / 2,
    });
    expect(f.to.pose.frame).toBe(WALK_FRAMES / 2);
  });

  test("facing left mirrors the side view; away shows the back", () => {
    expect(
      characterFrame({ look: "hero", facing: Math.PI, walking: true, t: 0 }).to,
    ).toMatchObject({
      flip: true,
      pose: { view: "side" },
    });
    expect(
      characterFrame({
        look: "hero",
        facing: -Math.PI / 2,
        walking: true,
        t: 0,
      }).to,
    ).toMatchObject({
      flip: false,
      pose: { view: "back" },
    });
  });

  test("idle frames, blink and gaze follow the clock", () => {
    const frames = new Set<number>();
    let blinks = 0;
    const gazes = new Set<number>();
    for (let t = 0; t < 60; t += 0.01) {
      const p = characterFrame({
        look: "villager1",
        facing: Math.PI / 2,
        walking: false,
        t,
      }).to.pose;
      frames.add(p.frame);
      if (p.blink) blinks++;
      gazes.add(p.gaze);
      const side = characterFrame({
        look: "villager1",
        facing: 0,
        walking: false,
        t,
      }).to.pose;
      expect(side.gaze).toBe(0);
    }
    expect(frames.size).toBe(IDLE_FRAMES);
    expect(blinks).toBeGreaterThan(0);
    expect([...gazes].sort()).toEqual([-1, 0, 1]);
  });

  test("a turn cross-fades over 0.12 s, then settles", () => {
    const tracker = createTurnTracker();
    const frameAt = (facing: number, t: number) =>
      characterFrame({
        look: "hero",
        facing,
        walking: true,
        t,
        turn: tracker.observe("hero", facing, t),
      });
    const first = frameAt(0, 0);
    expect(first.from).toBeNull();
    const mid = frameAt(Math.PI / 2, 1);
    expect(mid.from?.pose.view).toBe("side");
    expect(mid.to.pose.view).toBe("front");
    expect(mid.to.alpha).toBe(0);
    const half = frameAt(Math.PI / 2, 1.06);
    expect(half.to.alpha).toBeCloseTo(0.5, 6);
    expect(half.from?.alpha).toBeCloseTo(0.5, 6);
    const done = frameAt(Math.PI / 2, 1.2);
    expect(done.from).toBeNull();
    expect(done.to.alpha).toBe(1);
  });

  test("poseKey is stable and ignores mirroring", () => {
    const a = characterFrame({
      look: "hero",
      facing: 0,
      walking: false,
      t: 3,
    }).to;
    const b = characterFrame({
      look: "hero",
      facing: Math.PI,
      walking: false,
      t: 3,
    }).to;
    expect(poseKey(a.pose)).toBe(poseKey(b.pose));
    expect(a.flip).not.toBe(b.flip);
  });
});

describe("gait", () => {
  // the ankle of leg 0, in leg segments from the hip: forward and down
  const ankle = (
    look: (typeof LOOK_NAMES)[number],
    pace: number,
    p: number,
  ) => {
    const G = gait(LOOKS[look], {
      mode: "walk",
      p,
      pace,
      blink: false,
      gaze: 0,
    });
    const { th, kn } = G.legs[0]!;
    return {
      x: Math.sin(th) + Math.sin(th - kn),
      down: Math.cos(th) + Math.cos(th - kn),
      hip: G.hip,
    };
  };

  /** The hero's pace in the renderer (HERO_SPEED, px of ground / s): a brisk walk. */
  const HERO = paceOf(96);

  test("a planted foot goes back under the hip (nearly) as fast as the ground does", () => {
    // the slide this replaced: a leg swung by a sine covered the same ground per step at any
    // pace, so the hero moved twice as far as its feet did
    for (const look of LOOK_NAMES)
      for (const pace of [1, HERO]) {
        const L = LOOKS[look];
        const cycle = cycleLength(L, pace) / (LEG * L.h);
        const N = 400;
        let planted = 0;
        for (let i = 0; i < N; i++) {
          const a = ankle(look, pace, i / N);
          const b = ankle(look, pace, (i + 1) / N);
          const down = (f: typeof a) => Math.abs(f.down - f.hip) < 1e-6;
          if (!down(a) || !down(b)) continue;
          planted++;
          const back = (a.x - b.x) / (cycle / N);
          // a stroll: all of the ground, less what the foot rolls heel to toe; the hero's brisk
          // walk gives a little more, its step being as long as its legs allow
          expect(back).toBeGreaterThan(pace === 1 ? 0.75 : 0.7);
          expect(back).toBeLessThanOrEqual(1.0001);
        }
        expect(planted / N).toBeGreaterThan(0.5);
      }
  });

  test("the hero walks: a foot is on the ground all the way round", () => {
    expect(HERO).toBeLessThan(JOG_PACE);
    for (let i = 0; i < 200; i++) {
      const a = ankle("hero", HERO, i / 200);
      const b = ankle("hero", HERO, i / 200 + 0.5);
      expect(Math.max(a.down, b.down)).toBeCloseTo(a.hip, 6);
    }
  });

  test("a fright is a run: it leaves the ground between steps", () => {
    const pace = paceOf(130);
    expect(pace).toBeGreaterThanOrEqual(JOG_PACE);
    let flying = 0;
    for (let i = 0; i < 200; i++) {
      const a = ankle("villager1", pace, i / 200);
      const b = ankle("villager1", pace, i / 200 + 0.5);
      if (Math.max(a.down, b.down) < a.hip - 0.05) flying++;
    }
    expect(flying).toBeGreaterThan(0);
  });
});

describe("paintCharacterPose", () => {
  const views: CharacterView[] = ["front", "back", "side"];
  // one test per look: together they paint some 1500 poses, past a single test's time on a busy machine
  for (const look of LOOK_NAMES)
    test(`${look}: every view, mode and frame paints inside CHARACTER_BOX`, () => {
      for (const view of views) {
        const poses: CharacterPose[] = [];
        // a stroll, and the fastest anyone goes (a villager's run from the werewolf)
        for (const pace of [1, paceOf(130)])
          for (let frame = 0; frame < WALK_FRAMES; frame += pace === 1 ? 1 : 2)
            poses.push({
              look,
              view,
              mode: "walk",
              frame,
              pace,
              blink: false,
              gaze: 0,
            });
        for (let frame = 0; frame < IDLE_FRAMES; frame++)
          for (const [blink, gaze] of [
            [false, 0],
            [true, 0],
            [false, -1],
            [false, 1],
          ] as const)
            poses.push({
              look,
              view,
              mode: "idle",
              frame,
              pace: 1,
              blink,
              gaze,
            });
        for (const pose of poses) {
          const { above, below } = paintedExtent(
            (g) => paintCharacterPose(g, pose),
            0,
          );
          const ink = [above, below].filter((b) => b !== null);
          expect(ink.length).toBeGreaterThan(0);
          const box: [number, number, number, number] = [
            Math.min(...ink.map((b) => b[0])),
            Math.min(...ink.map((b) => b[1])),
            Math.max(...ink.map((b) => b[2])),
            Math.max(...ink.map((b) => b[3])),
          ];
          if (!boxWithin(box, BOX))
            throw new Error(
              `${poseKey(pose)} paints ${box.join(",")} outside ${BOX.join(",")}`,
            );
        }
      }
    });

  test("the shadow sits under the feet", () => {
    for (const look of LOOK_NAMES) {
      const { above, below } = paintedExtent(
        (g) => paintCharacterShadow(g, look),
        -10,
      );
      expect(above).toBeNull();
      expect(below && boxWithin(below, BOX)).toBe(true);
    }
  });
});
