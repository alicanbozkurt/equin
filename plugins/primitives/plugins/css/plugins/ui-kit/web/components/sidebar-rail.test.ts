import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { SIDEBAR_RAIL_BELOW_PX, sidebarFormFor } from "./sidebar-rail";

describe("sidebar rail form", () => {
  test("a surface under the threshold is a rail, at or above it a panel", () => {
    expect(sidebarFormFor(SIDEBAR_RAIL_BELOW_PX - 1)).toBe("rail");
    expect(sidebarFormFor(SIDEBAR_RAIL_BELOW_PX)).toBe("panel");
    expect(sidebarFormFor(1400)).toBe("panel");
  });

  test("an unmeasured surface (0) is the panel, never a guessed rail", () => {
    expect(sidebarFormFor(0)).toBe("panel");
  });

  // The rail's geometry is a container query in sidebar.tsx (Tailwind needs
  // the literal), its behaviour the measured form here: one threshold, two
  // spellings, which must agree or a surface between them would draw a rail
  // that does not peek (or peek a panel).
  test("sidebar.tsx's container queries spell the same threshold", () => {
    const source = readFileSync(
      join(import.meta.dir, "ui/sidebar.tsx"),
      "utf8",
    );
    const spelled = [...source.matchAll(/@max-\[(\d+)px\]\/sidebar-surface:/g)];
    expect(spelled.length).toBeGreaterThan(0);
    for (const m of spelled) expect(Number(m[1])).toBe(SIDEBAR_RAIL_BELOW_PX);
  });
});
