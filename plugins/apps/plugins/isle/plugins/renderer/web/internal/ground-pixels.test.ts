import { describe, expect, test } from "bun:test";
import { WorldModel } from "@plugins/apps/plugins/isle/plugins/world/core";
import { GT, groundKernel } from "./ground-pixels";

/** The tile at the middle of the home island (island 0), coloured with and without snow. */
function tiles() {
  const M = new WorldModel(1);
  const home = M.island(0);
  const [x0, y0, x1, y1] = home.bounds;
  const tx = Math.floor((x0 + x1) / 2 / GT);
  const ty = Math.floor((y0 + y1) / 2 / GT);
  const bake = (snow: boolean) => {
    const k = groundKernel(M, tx, ty, [home], snow);
    k.rows(0, k.h);
    return k;
  };
  return { plain: bake(false), snowy: bake(true) };
}

describe("groundKernel under snow", () => {
  const { plain, snowy } = tiles();

  test("the water mask is the same: snow changes no shoreline", () => {
    expect(Array.from(snowy.mask)).toEqual(Array.from(plain.mask));
  });

  test("water keeps its colour; the land turns lighter", () => {
    let land = 0;
    let lighter = 0;
    for (let i = 0; i < plain.img.length; i += 4) {
      const water = plain.mask[i + 3] === 255;
      const a = plain.img[i]! + plain.img[i + 1]! + plain.img[i + 2]!;
      const b = snowy.img[i]! + snowy.img[i + 1]! + snowy.img[i + 2]!;
      if (water) {
        expect(b).toBe(a);
        continue;
      }
      if (plain.mask[i + 3] !== 0) continue; // the sand line's ramp
      land++;
      if (b > a) lighter++;
    }
    expect(land).toBeGreaterThan(1000);
    expect(lighter / land).toBeGreaterThan(0.6);
  });
});
