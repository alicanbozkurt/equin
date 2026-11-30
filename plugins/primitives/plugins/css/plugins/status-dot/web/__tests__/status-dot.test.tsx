import { describe, it, expect, afterEach } from "vitest";
import { cleanup, render } from "@testing-library/react";
import type { ReactElement } from "react";
import { ControlSizeProvider } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { paintClass } from "@plugins/primitives/plugins/css/plugins/badge/core";
import { StatusDot, statusDotPaintClass } from "../internal/status-dot";

afterEach(cleanup);

function dot(ui: ReactElement): Element {
  return render(ui).container.firstElementChild!;
}

describe("StatusDot paint", () => {
  it("fills with the colour class", () => {
    const el = dot(<StatusDot colorClass={paintClass("bg-primary")} />);
    expect(el.classList.contains("bg-primary")).toBe(true);
    expect(el.classList.contains("border")).toBe(false);
  });

  it("draws a hollow 1px ring with the ring class", () => {
    const el = dot(<StatusDot ringClass={paintClass("border-primary")} />);
    expect(el.classList.contains("border")).toBe(true);
    expect(el.classList.contains("border-primary")).toBe(true);
    expect(el.classList.contains("bg-transparent")).toBe(true);
  });

  it("gives a surface drawing its own dot the same classes", () => {
    expect(statusDotPaintClass({ colorClass: paintClass("bg-primary") })).toBe(
      "bg-primary",
    );
    expect(
      statusDotPaintClass({ ringClass: paintClass("border-primary") }),
    ).toBe("border bg-transparent border-primary");
  });

  it("rejects a dot that is both filled and hollow", () => {
    dot(
      // @ts-expect-error — the paint is one arm or the other, never both.
      <StatusDot
        colorClass={paintClass("bg-primary")}
        ringClass={paintClass("border-primary")}
      />,
    );
  });

  it("refuses a status colour in the raw arms", () => {
    // @ts-expect-error — a status colour is painted by its tone, never raw.
    paintClass("bg-success");
    // @ts-expect-error — nor hidden in a multi-class string.
    paintClass("bg-categorical-1/15 text-warning");
    const unchecked: string = "bg-primary";
    // @ts-expect-error — a non-literal string cannot be checked, so it is refused.
    paintClass(unchecked);
    const hue: string = "primary";
    // @ts-expect-error — nor a template with an unchecked hole.
    paintClass(`bg-${hue}`);
    // @ts-expect-error — a bare string is not a PaintClass.
    dot(<StatusDot colorClass="bg-primary" />);
  });
});

describe("StatusDot size", () => {
  it("reads the density tier's status-dot token", () => {
    expect(
      dot(
        <StatusDot colorClass={paintClass("bg-primary")} />,
      ).classList.contains("size-status-dot-md"),
    ).toBe(true);
    const xs = dot(
      <ControlSizeProvider size="xs">
        <StatusDot ringClass={paintClass("border-primary")} />
      </ControlSizeProvider>,
    );
    expect(xs.classList.contains("size-status-dot-xs")).toBe(true);
  });
});

describe("StatusDot tone", () => {
  it("paints a status by its meaning, filled or hollow", () => {
    expect(statusDotPaintClass({ tone: "live" })).toBe("bg-info");
    expect(statusDotPaintClass({ tone: "success" })).toBe("bg-success");
    expect(statusDotPaintClass({ tone: "attention", hollow: true })).toBe(
      "border bg-transparent border-warning",
    );
    const el = dot(<StatusDot tone="failed" />);
    expect(el.classList.contains("bg-destructive")).toBe(true);
  });

  it("rejects a dot with both a tone and a raw class", () => {
    // @ts-expect-error — a status dot names its tone, never its colour too.
    dot(<StatusDot tone="live" colorClass={paintClass("bg-primary")} />);
  });
});

describe("StatusDot moving", () => {
  it("draws the spinning working glyph in the tone's colour", () => {
    const el = dot(<StatusDot tone="live" moving />);
    expect(el.tagName.toLowerCase()).toBe("svg");
    expect(el.classList.contains("text-info")).toBe(true);
    expect(el.classList.contains("animate-spin")).toBe(true);
  });

  it("pulses a dot a surface paints itself", () => {
    expect(statusDotPaintClass({ tone: "live", moving: true })).toBe(
      "bg-info animate-pulse motion-reduce:animate-none",
    );
  });
});
