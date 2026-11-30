import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { BuildStatusBadge } from "../components/build-status";

afterEach(cleanup);

describe("BuildStatusBadge", () => {
  it("draws a running build live: a blue badge and the moving working glyph", () => {
    const { container } = render(
      <BuildStatusBadge run={{ finishedAt: null, exitCode: null }} />,
    );
    const badge = container.firstElementChild!;
    expect(badge.classList.contains("bg-info/15")).toBe(true);
    const glyph = badge.querySelector("svg");
    expect(glyph?.classList.contains("text-info")).toBe(true);
    expect(glyph?.classList.contains("animate-spin")).toBe(true);
    expect(container.querySelector(".animate-pulse")).toBeNull();
  });

  it("draws a superseded build faint, never a status colour", () => {
    const { container } = render(
      <BuildStatusBadge run={{ finishedAt: new Date(0), exitCode: 75 }} />,
    );
    const badge = container.firstElementChild!;
    expect(badge.className).not.toMatch(/info|warning|success|destructive/);
  });
});
