import { describe, expect, test } from "bun:test";
import {
  boxWithin,
  paintedExtent,
} from "@plugins/apps/plugins/isle/plugins/buildings/core/testing";
import {
  paintWerewolf,
  paintWerewolfShadow,
  WEREWOLF_BOX,
  werewolfEye,
  type WerewolfPose,
} from "./werewolf";

const poses: WerewolfPose[] = [];
for (const pace of ["stand", "prowl", "run"] as const)
  for (let i = 0; i < 12; i++)
    for (const howl of pace === "run" ? [0] : [0, 0.5, 1])
      poses.push({ pace, phase: i * 7.3, howl, t: i * 0.37 });

describe("paintWerewolf", () => {
  test("every pose paints inside WEREWOLF_BOX, its eye on its head", () => {
    for (const pose of poses) {
      const { above, below } = paintedExtent((g) => {
        paintWerewolfShadow(g);
        paintWerewolf(g, pose);
      }, 0);
      const ink = [above, below].filter((b) => b !== null);
      expect(ink.length).toBeGreaterThan(0);
      for (const b of ink)
        if (!boxWithin(b, WEREWOLF_BOX))
          throw new Error(
            `${pose.pace} ${pose.phase} howl ${pose.howl} paints ${b.join(",")} outside ${WEREWOLF_BOX.join(",")}`,
          );
      const [ex, ey] = werewolfEye(pose);
      expect(above && ex > above[0] && ex < above[2]).toBe(true);
      expect(ey).toBeLessThan(-22);
    }
  });

  test("a howl throws the head back: the eye rises and comes back over the body", () => {
    const at = (howl: number) =>
      werewolfEye({ pace: "prowl", phase: 0, howl, t: 0 });
    expect(at(1)[1]).toBeLessThan(at(0)[1] - 5);
    expect(at(1)[0]).toBeLessThan(at(0)[0] - 5);
  });
});
