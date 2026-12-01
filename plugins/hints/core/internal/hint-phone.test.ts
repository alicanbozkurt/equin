import { describe, expect, it } from "bun:test";
import { defineHintAnchor } from "./anchors";
import { defineHint, defineTour } from "./declarations";

const anchor = defineHintAnchor("test.hint-touch");

describe("defineHint phone copy", () => {
  it("a hover tip carries its phone copy", () => {
    const hint = defineHint({
      id: "test.hover",
      anchor,
      title: "t",
      body: "Hover it.",
      actOn: "hover",
      phone: { body: "Tap it." },
    });
    expect(hint.phone?.body).toBe("Tap it.");
  });

  it("a hover tip without phone copy is refused by the type", () => {
    const def = () =>
      // @ts-expect-error — actOn "hover" requires `phone`.
      defineHint({
        id: "test.no-touch",
        anchor,
        title: "t",
        body: "b",
        actOn: "hover",
      });
    expect(def).not.toThrow();
  });

  it("a press tip may omit it", () => {
    const hint = defineHint({
      id: "test.press",
      anchor,
      title: "t",
      body: "b",
    });
    expect(hint.phone).toBeUndefined();
  });
});

interface StepData {
  readonly floating: boolean;
}

const app = { id: "test", basePath: "/test" } as never;

describe("defineTour step phone copy", () => {
  it("a step whose gesture may be a hover carries its phone copy", () => {
    const tour = defineTour<StepData>({
      id: "test.tour-hover",
      app,
      initialData: { floating: true },
      steps: [
        {
          id: "bar",
          anchor,
          title: "t",
          body: "Hover it.",
          advanceOn: (d) => (d.floating ? "anchor-hover" : null),
          phone: { body: "Tap it." },
        },
      ],
    });
    expect(tour.steps[0].phone?.body).toBe("Tap it.");
  });

  it("a hover step without phone copy is refused by the type", () => {
    const def = () =>
      defineTour<StepData>({
        id: "test.tour-no-phone",
        app,
        initialData: { floating: true },
        steps: [
          // @ts-expect-error — a hover gesture requires `phone`.
          {
            id: "plain",
            anchor,
            title: "t",
            body: "b",
            advanceOn: "anchor-hover",
          },
        ],
      });
    expect(def).not.toThrow();
  });

  it("a step whose gesture may resolve to a hover is refused without it too", () => {
    const def = () =>
      defineTour<StepData>({
        id: "test.tour-data-no-phone",
        app,
        initialData: { floating: true },
        steps: [
          // @ts-expect-error — a gesture that may resolve to a hover requires `phone`.
          {
            id: "data",
            anchor,
            title: "t",
            body: "b",
            advanceOn: (d: StepData) => (d.floating ? "anchor-hover" : null),
          },
        ],
      });
    expect(def).not.toThrow();
  });

  it("a click step may omit it", () => {
    const tour = defineTour<StepData>({
      id: "test.tour-click",
      app,
      initialData: { floating: true },
      steps: [
        { id: "a", anchor, title: "t", body: "b", advanceOn: "anchor-click" },
      ],
    });
    expect(tour.steps[0].phone).toBeUndefined();
  });
});
