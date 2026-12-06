import { describe, expect, test } from "bun:test";
import { readPrototypeEntry } from "./option-source";
import { foldScenes, groupScenes, sceneLabel } from "./scenes";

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
      {
        kind: "scene" as const,
        name: undefined,
        content: "#a",
        title: undefined,
      },
      { kind: "scene" as const, name: "Bad", content: "#a", title: undefined },
      {
        kind: "scene" as const,
        name: "no-hash",
        content: "m=q6",
        title: undefined,
      },
      { kind: "scene" as const, name: "empty", content: "#", title: undefined },
      { kind: "scene" as const, name: "ok", content: "#a", title: undefined },
      { kind: "scene" as const, name: "ok", content: "#b", title: undefined },
    ]);
    expect(scenes).toEqual([{ name: "ok", fragment: "#a" }]);
    expect(problems).toHaveLength(5);
    expect(problems[2]).toContain("with its #");
    expect(problems[4]).toContain("declared twice");
  });

  test("a group line groups the scenes after it, up to the next one", () => {
    const { sceneSource } = readPrototypeEntry(
      page(
        `<meta name="prototype-scene" content="#a" data-name="inbox" />` +
          `<meta name="prototype-scene-group" content="Reply" />` +
          `<meta name="prototype-scene" content="#b" data-name="reply" />` +
          `<meta name="prototype-scene" content="#c" data-name="reply-all" />` +
          `<meta name="prototype-scene-group" content="" />` +
          `<meta name="prototype-scene" content="#d" data-name="reply-quote" />` +
          `<meta name="prototype-scene-group" content="Compose" />` +
          `<meta name="prototype-scene" content="#e" data-name="compose" />`,
      ),
    );
    const { scenes, problems } = foldScenes(sceneSource);
    expect(problems).toEqual([
      expect.stringContaining('prototype-scene-group"> has no label'),
    ]);
    expect(
      groupScenes(scenes).map((g) => [g.label, g.scenes.map((s) => s.name)]),
    ).toEqual([
      [null, ["inbox"]],
      ["Reply", ["reply", "reply-all", "reply-quote"]],
      ["Compose", ["compose"]],
    ]);
  });

  test("the label is the title, else the name humanized", () => {
    expect(sceneLabel({ name: "bcc-warning", fragment: "#x" })).toBe(
      "Bcc warning",
    );
    expect(sceneLabel({ name: "a", fragment: "#x", title: "Hi" })).toBe("Hi");
  });
});
