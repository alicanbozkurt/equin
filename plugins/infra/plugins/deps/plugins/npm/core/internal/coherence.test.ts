import { describe, expect, test } from "bun:test";
import {
  groupProblems,
  policyProblems,
  unrangedSpecs,
  wrappersUndeclared,
} from "./coherence";
import { exactAt, parseSpec, rangeAt } from "./spec";
import {
  installedVersions,
  parseLock,
  type Declared,
  type Workspace,
} from "./workspace";

function declared(name: string, raw: string): Declared {
  return {
    manifest: "package.json",
    workspace: "root",
    section: "dependencies",
    name,
    raw,
    spec: parseSpec(raw),
  };
}

describe("parseSpec", () => {
  test("ranges, exact pins, tags and workspace links", () => {
    expect(parseSpec("^1.2.3")).toEqual({
      kind: "range",
      op: "^",
      version: "1.2.3",
    });
    expect(parseSpec("~6.0.3")).toEqual({
      kind: "range",
      op: "~",
      version: "6.0.3",
    });
    expect(parseSpec("18.3.0-beta.17")).toEqual({
      kind: "exact",
      version: "18.3.0-beta.17",
    });
    expect(parseSpec("latest").kind).toBe("other");
    expect(parseSpec(">=1").kind).toBe("other");
    expect(parseSpec("workspace:*").kind).toBe("workspace");
  });

  test("an npm alias of a range is a range of its target; of anything else, not", () => {
    const alias = parseSpec(
      "npm:@embedded-postgres/darwin-arm64@^18.7.0-beta.19",
    );
    expect(alias).toEqual({
      kind: "alias",
      of: "@embedded-postgres/darwin-arm64",
      range: { kind: "range", op: "^", version: "18.7.0-beta.19" },
    });
    expect(parseSpec("npm:is-number@~6.0.0")).toEqual({
      kind: "alias",
      of: "is-number",
      range: { kind: "range", op: "~", version: "6.0.0" },
    });
    expect(parseSpec("npm:is-number@6.0.0").kind).toBe("other");
    expect(parseSpec("npm:is-number").kind).toBe("other");
    expect(parseSpec("npm:@scope/x@latest").kind).toBe("other");
  });

  test("a move rewrites an alias's range and keeps its target", () => {
    const alias = parseSpec("npm:@s/p@^18.1.0");
    if (alias.kind !== "alias") throw new Error("not an alias");
    expect(rangeAt(alias, "18.2.0")).toBe("npm:@s/p@^18.2.0");
    expect(exactAt(alias, "18.2.0")).toBe("npm:@s/p@18.2.0");
    const range = parseSpec("~1.0.0");
    if (range.kind !== "range") throw new Error("not a range");
    expect(rangeAt(range, "1.0.4")).toBe("~1.0.4");
    expect(exactAt(range, "1.0.4")).toBe("1.0.4");
  });
});

describe("installedVersions with an npm alias", () => {
  const lockText = (aliasIdent: string) => `{
    "lockfileVersion": 1,
    "workspaces": { "": { "name": "root" }, },
    "packages": {
      "@s/p": ["@s/p@19.0.0", "", {}, "sha"],
      "p-previous": ["${aliasIdent}", "", {}, "sha"],
      "b/p-previous": ["@t/q@18.2.0", "", {}, "sha"],
    },
  }`;
  const ws = (aliasIdent: string, extra: Declared[] = []): Workspace => ({
    declared: [
      declared("@s/p", "^19.0.0"),
      declared("p-previous", "npm:@s/p@^18.2.0"),
      ...extra,
    ],
    policies: [],
    policyErrors: [],
    lock: parseLock(lockText(aliasIdent)),
  });

  test("the alias is its own package, moved along its target's releases", () => {
    expect(installedVersions(ws("@s/p@18.2.0"))).toEqual([
      { name: "@s/p", current: "19.0.0", registry: "@s/p" },
      { name: "p-previous", current: "18.2.0", registry: "@s/p" },
    ]);
  });

  test("a lock installing another package under the alias throws", () => {
    expect(() => installedVersions(ws("@other/p@18.2.0"))).toThrow(
      /installs @other\/p as p-previous/,
    );
  });

  test("one declared name aliasing two packages throws", () => {
    expect(() =>
      installedVersions(
        ws("@s/p@18.2.0", [
          {
            ...declared("p-previous", "npm:@t/q@^18.2.0"),
            manifest: "b/package.json",
            workspace: "b",
          },
        ]),
      ),
    ).toThrow(/one declared name is one registry package/);
  });

  test("an alias is a copy of its own name, never a second copy of its target", () => {
    const lock = parseLock(lockText("@s/p@18.2.0"));
    expect([...lock.copies("@s/p")]).toEqual(["19.0.0"]);
    expect([...lock.copies("p-previous")]).toEqual(["18.2.0"]);
  });
});

describe("unrangedSpecs", () => {
  test("flags exact pins and tags, with the fix for a pin", () => {
    expect(
      unrangedSpecs([
        declared("a", "^1.0.0"),
        declared("b", "3.9.6"),
        declared("c", "latest"),
      ]),
    ).toEqual([
      'package.json: dependencies.b is "3.9.6" — write "^3.9.6"',
      'package.json: dependencies.c is "latest"',
    ]);
  });
});

describe("policyProblems", () => {
  const base = {
    policyErrors: [],
    declared: [declared("a", "^1.0.0")],
    today: "2026-10-16",
  };

  test("a hold may last 90 days, not more", () => {
    const hold = (reviewBy: string) => ({
      ...base,
      policies: [
        {
          manifest: "package.json",
          policy: {
            holds: [{ names: ["a"], below: "2.0.0", reason: "r", reviewBy }],
          },
        },
      ],
    });
    expect(policyProblems(hold("2027-01-14"))).toEqual([]);
    expect(policyProblems(hold("2027-01-15"))).toEqual([
      expect.stringContaining("at most 90 days unreviewed"),
    ]);
  });

  test("a group naming an undeclared package", () => {
    expect(
      policyProblems({
        ...base,
        policies: [
          {
            manifest: "package.json",
            policy: {
              groups: [
                {
                  id: "g",
                  members: ["a", "zz"],
                  agree: "version",
                  reason: "r",
                },
              ],
            },
          },
        ],
      }),
    ).toEqual([expect.stringContaining("names zz")]);
  });

  test("wraps.after must name another declared group", () => {
    const withAfter = (after: string) => ({
      ...base,
      declared: [declared("a", "^1.0.0"), declared("b", "^1.0.0")],
      policies: [
        {
          manifest: "package.json",
          policy: {
            groups: [
              {
                id: "server",
                members: ["a", "b"],
                agree: "version" as const,
                reason: "r",
              },
              {
                id: "client",
                members: ["a", "b"],
                agree: "version" as const,
                reason: "r",
                wraps: {
                  name: "Up",
                  tags: {
                    repo: "https://example.com/up",
                    pattern: "^v(\\d+)$",
                  },
                  agree: "major" as const,
                  prerequisite: "publish it",
                  after,
                },
              },
            ],
          },
        },
      ],
    });
    expect(policyProblems(withAfter("server"))).toEqual([]);
    expect(policyProblems(withAfter("nope"))).toEqual([
      expect.stringContaining('wraps.after names "nope"'),
    ]);
    expect(policyProblems(withAfter("client"))).toEqual([
      expect.stringContaining('wraps.after names "client"'),
    ]);
  });
});

describe("groupProblems over a lock", () => {
  const lock = parseLock(`{
    "lockfileVersion": 1,
    "workspaces": { "": { "name": "root" }, },
    "packages": {
      "a": ["a@1.0.0", "", {}, "sha"],
      "b": ["b@1.0.0", "", {}, "sha"],
      "c": ["c@1.1.0", "", {}, "sha"],
      "x/a": ["a@0.9.0", "", {}, "sha"],
    },
  }`);
  const policies = (members: string[]) => [
    {
      manifest: "package.json",
      policy: {
        groups: [{ id: "g", members, agree: "version" as const, reason: "r" }],
      },
    },
  ];

  test("agreeing members pass", () => {
    expect(groupProblems(policies(["b", "b"]), lock)).toEqual([]);
  });

  test("two copies of a member, and members that disagree", () => {
    expect(groupProblems(policies(["a", "c"]), lock)).toEqual([
      expect.stringContaining("a is locked at 2 versions"),
      expect.stringContaining("must agree on version"),
    ]);
  });
});

describe("wrappersUndeclared", () => {
  const wraps = {
    name: "Up",
    tags: { repo: "https://example.com/up", pattern: "^v(\\d+)$" },
    agree: "major" as const,
    prerequisite: "publish it",
  };
  const policies = (withWraps: boolean) => [
    { manifest: "package.json", policy: { ownScopes: ["@own"] } },
    {
      manifest: "sub/package.json",
      policy: {
        groups: [
          {
            id: "g",
            members: ["@own/a", "@own/b"],
            agree: "version" as const,
            reason: "r",
            ...(withWraps ? { wraps } : {}),
          },
        ],
      },
    },
  ];
  const deps = [
    declared("@own/a", "^1.0.0"),
    declared("@own/b", "^1.0.0"),
    declared("@other/c", "^1.0.0"),
  ];

  test("a package in an own scope needs a group declaring what it wraps", () => {
    expect(wrappersUndeclared(policies(true), deps)).toEqual([]);
    expect(wrappersUndeclared(policies(false), deps)).toEqual([
      expect.stringContaining("@own/a"),
      expect.stringContaining("@own/b"),
    ]);
  });

  test("an alias of a package in an own scope is ours too", () => {
    const alias = declared("a-previous", "npm:@own/a@^0.9.0");
    expect(wrappersUndeclared(policies(true), [...deps, alias])).toEqual([
      expect.stringContaining("a-previous is in a scope we publish"),
    ]);
  });

  test("ownScopes only at the root", () => {
    expect(
      policyProblems({
        policyErrors: [],
        declared: deps,
        today: "2026-10-16",
        policies: [
          {
            manifest: "sub/package.json",
            policy: { ownScopes: ["@own"] },
          },
        ],
      }),
    ).toEqual([expect.stringContaining("root package.json")]);
  });
});
