import { describe, expect, test } from "bun:test";
import {
  ABSENT,
  heldAfterCompaction,
  heldAfterNotice,
  heldAtSpawn,
  owedSections,
  UNKNOWN,
  versionOf,
  type RenderedSection,
} from "./held";

const supervisor = {
  id: "supervisor-prompt",
  label: "Supervisor prompt",
  prompted: true,
  followsMandate: true,
};
const tree = {
  id: "tree-digest",
  label: "Task tree",
  prompted: false,
  followsMandate: true,
};
const source = {
  id: "source-page",
  label: "Source page",
  prompted: true,
  followsMandate: false,
};

const v1 = "<equin-context>decisions v1</equin-context>";
const v2 = "<equin-context>decisions v2 — exact URLs</equin-context>";

function owed(
  rendered: RenderedSection[],
  held: Parameters<typeof owedSections>[1],
  onlyChanged = true,
) {
  return owedSections(rendered, held, new Set(), { onlyChanged });
}

describe("the 2026-12-01 supervisor: a notice outlives a restart", () => {
  test("a restart under an older notice is stale, and the current version is owed", () => {
    // 11-26: the mandate change notice carried v1.
    const atLaunch = heldAtSpawn(
      [{ section: supervisor, wrapped: null }],
      undefined,
    );
    expect(atLaunch.stale).toBe(false);
    const noticed = heldAfterNotice(atLaunch.held, {
      [supervisor.id]: versionOf(v1),
    });

    // 12-01 17:56: restarted with v2 in its system prompt — the v1 notice in
    // its conversation still replaces it.
    const restart = heldAtSpawn([{ section: supervisor, wrapped: v2 }], {
      sections: [{ id: supervisor.id }],
      held: noticed,
    });
    expect(restart.stale).toBe(true);
    const due = owed([{ section: supervisor, wrapped: v2 }], restart.held);
    expect(due.sections).toEqual([
      { kind: "current", id: supervisor.id, label: supervisor.label, text: v2 },
    ]);

    // Once sent, the same version is never sent again — nor is a restart stale.
    const after = heldAfterNotice(restart.held, due.sent);
    expect(
      owed([{ section: supervisor, wrapped: v2 }], after).sections,
    ).toEqual([]);
    expect(
      heldAtSpawn([{ section: supervisor, wrapped: v2 }], {
        sections: [{ id: supervisor.id }],
        held: after,
      }).stale,
    ).toBe(false);
  });

  test("a restart under a notice of the same version is not stale", () => {
    const held = {
      [supervisor.id]: { spawned: versionOf(v1), noticed: versionOf(v2) },
    };
    expect(
      heldAtSpawn([{ section: supervisor, wrapped: v2 }], {
        sections: [{}],
        held,
      }).stale,
    ).toBe(false);
  });
});

describe("a prompt edit", () => {
  test("sends only the sections whose version the agent does not follow", () => {
    const { held } = heldAtSpawn(
      [
        { section: supervisor, wrapped: v1 },
        { section: source, wrapped: "<s/>" },
      ],
      undefined,
    );
    const due = owed(
      [
        { section: supervisor, wrapped: v2 },
        { section: source, wrapped: "<s/>" },
      ],
      held,
    );
    expect(due.sections.map((s) => s.id)).toEqual([supervisor.id]);
    expect(due.sent).toEqual({ [supervisor.id]: versionOf(v2) });
  });

  test("an agent whose section rendered nothing, and still does, gets nothing", () => {
    const { held } = heldAtSpawn(
      [{ section: supervisor, wrapped: null }],
      undefined,
    );
    expect(
      owed([{ section: supervisor, wrapped: null }], held).sections,
    ).toEqual([]);
  });

  test("a section the agent follows and that now renders nothing is withdrawn", () => {
    const { held } = heldAtSpawn(
      [{ section: supervisor, wrapped: v1 }],
      undefined,
    );
    const due = owed([{ section: supervisor, wrapped: null }], held);
    expect(due.sections).toEqual([
      { kind: "withdrawn", id: supervisor.id, label: supervisor.label },
    ]);
    expect(due.sent).toEqual({ [supervisor.id]: ABSENT });
    // Withdrawn once, not again.
    expect(
      owed(
        [{ section: supervisor, wrapped: null }],
        heldAfterNotice(held, due.sent),
      ).sections,
    ).toEqual([]);
  });

  test("a restated notice (a mandate change) sends every picked section", () => {
    const { held } = heldAtSpawn(
      [{ section: supervisor, wrapped: v1 }],
      undefined,
    );
    expect(
      owed([{ section: supervisor, wrapped: v1 }], held, false).sections,
    ).toHaveLength(1);
  });
});

describe("listings", () => {
  test("a notice of a listing is not recorded, so a restart is never stale on it", () => {
    const { held } = heldAtSpawn(
      [{ section: tree, wrapped: "<t1/>" }],
      undefined,
    );
    const due = owed([{ section: tree, wrapped: "<t2/>" }], held, false);
    expect(due.sections).toHaveLength(1);
    expect(due.sent).toEqual({});
    expect(
      heldAtSpawn([{ section: tree, wrapped: "<t3/>" }], {
        sections: [{}],
        held: heldAfterNotice(held, due.sent),
      }).stale,
    ).toBe(false);
  });
});

describe("rows composed before versions were recorded", () => {
  test("a restart takes the prompted sections a notice could carry as unknown", () => {
    const spawn = heldAtSpawn(
      [
        { section: supervisor, wrapped: v2 },
        { section: source, wrapped: "<s/>" },
        { section: tree, wrapped: "<t/>" },
      ],
      { sections: [{ id: supervisor.id }], held: {} },
    );
    expect(spawn.stale).toBe(true);
    expect(spawn.held[supervisor.id]?.noticed).toBe(UNKNOWN);
    expect(spawn.held[source.id]?.noticed).toBeNull();
    expect(spawn.held[tree.id]?.noticed).toBeNull();
  });

  test("a running one is sent its sections once", () => {
    const due = owed([{ section: supervisor, wrapped: v2 }], {});
    expect(due.sections).toHaveLength(1);
    expect(
      owed(
        [{ section: supervisor, wrapped: v2 }],
        heldAfterNotice({}, due.sent),
      ).sections,
    ).toEqual([]);
  });
});

describe("a compaction", () => {
  test("folds the notices: what the system prompt carries in an older version is owed", () => {
    const spawned = heldAtSpawn(
      [{ section: supervisor, wrapped: v1 }],
      undefined,
    ).held;
    const noticed = heldAfterNotice(spawned, {
      [supervisor.id]: versionOf(v2),
    });
    expect(
      owed([{ section: supervisor, wrapped: v2 }], noticed).sections,
    ).toEqual([]);
    const compacted = heldAfterCompaction(noticed);
    expect(
      owed([{ section: supervisor, wrapped: v2 }], compacted).sections,
    ).toHaveLength(1);
  });

  test("owes nothing when the system prompt is current", () => {
    const spawned = heldAtSpawn(
      [{ section: supervisor, wrapped: v2 }],
      undefined,
    ).held;
    expect(
      owed([{ section: supervisor, wrapped: v2 }], heldAfterCompaction(spawned))
        .sections,
    ).toEqual([]);
  });
});
