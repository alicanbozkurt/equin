import { describe, expect, test } from "bun:test";
import { readPrototypeEntry } from "./option-source";
import { foldScenes, sceneLabel } from "./scenes";

const page = (head: string) =>
  `<!doctype html><html><head><title>T</title>${head}</head><body></body></html>`;

describe("scenes", () => {
  test("reads each tag's attributes, decoded, in order", () => {
    const { sceneSource } = readPrototypeEntry(
      page(
        `<meta name="prototype-scene" content="#m=q6&amp;reply=all" data-name="bcc-warning" data-title="Reply all, Bcc | open" />` +
          `<meta name="prototype-scene" content="#compose=1" data-name="compose" />`,
      ),
    );
    expect(foldScenes(sceneSource)).toEqual({
      scenes: [
        {
          name: "bcc-warning",
          fragment: "#m=q6&reply=all",
          title: "Reply all, Bcc | open",
        },
        { name: "compose", fragment: "#compose=1" },
      ],
      problems: [],
    });
  });

  test("a tag that cannot be a scene is a problem, never a scene", () => {
    const { scenes, problems } = foldScenes([
      { name: undefined, content: "#a", title: undefined },
      { name: "Bad", content: "#a", title: undefined },
      { name: "no-hash", content: "m=q6", title: undefined },
      { name: "empty", content: "#", title: undefined },
      { name: "ok", content: "#a", title: undefined },
      { name: "ok", content: "#b", title: undefined },
    ]);
    expect(scenes).toEqual([{ name: "ok", fragment: "#a" }]);
    expect(problems).toHaveLength(5);
    expect(problems[2]).toContain("with its #");
    expect(problems[4]).toContain("declared twice");
  });

  test("the label is the title, else the name humanized", () => {
    expect(sceneLabel({ name: "bcc-warning", fragment: "#x" })).toBe(
      "Bcc warning",
    );
    expect(sceneLabel({ name: "a", fragment: "#x", title: "Hi" })).toBe("Hi");
  });
});
