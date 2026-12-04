import { describe, expect, test } from "bun:test";
import {
  renderAdoptionMigration,
  renderMergeSnapshotMigration,
  renderPhasedMigration,
  renderSnapshotHeader,
  type Supersession,
} from "@plugins/database/plugins/migrations/plugins/phases/core";
import {
  judgeOrphanedMigrations,
  orphanedAppliedMigrations,
  pendingBranchSchemaMigrations,
  type OrphanedMigrationsInput,
} from "./orphaned-applied";

const SNAP_A = "11111111-1111-4111-8111-111111111111";
const SNAP_B = "22222222-2222-4222-8222-222222222222";
const SNAP_C = "33333333-3333-4333-8333-333333333333";

// A branch schema migration: snapshot header + phased DDL.
const schema = (supersedes: Supersession | null = null) =>
  renderSnapshotHeader({ id: SNAP_B, parents: [SNAP_A] }) +
  renderPhasedMigration({
    expand: 'ALTER TABLE "t" ADD COLUMN "c" text;',
    contract: "",
    claims: [],
    supersedes,
  });

const PUBLISHED = "20260101_000000_aaaaaaaa__published.sql";
const BRANCH_A = "20261201_000000_11111111__mail_invites.sql";
const BRANCH_B = "20261204_000000_22222222__mail_invites.sql";

const input = (
  over: Partial<OrphanedMigrationsInput>,
): OrphanedMigrationsInput => ({
  applied: new Map(),
  files: [],
  published: new Set(),
  mainApplied: new Set(),
  ...over,
});

describe("orphanedAppliedMigrations", () => {
  test("a branch migration the reset replaced without a header is orphaned", () => {
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([
            ["aaaaaaaa", PUBLISHED],
            ["11111111", BRANCH_A],
          ]),
          files: [
            { file: PUBLISHED, sqlText: "SELECT 1;" },
            { file: BRANCH_B, sqlText: schema() },
          ],
          published: new Set([PUBLISHED]),
        }),
      ),
    ).toEqual([{ hash: "11111111", file: BRANCH_A }]);
  });

  test("a hash a file on disk supersedes is accounted for", () => {
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([["11111111", BRANCH_A]]),
          files: [
            {
              file: BRANCH_B,
              sqlText: schema({ direct: ["11111111"], inherited: [] }),
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  test("an inherited lineage line accounts for the hashes it names", () => {
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([
            ["0badf00d", "20261130_000000_0badf00d__first.sql"],
            ["12345678", "20261130_000001_12345678__second.sql"],
          ]),
          files: [
            {
              file: BRANCH_B,
              sqlText: schema({
                direct: ["a1b2c3d4"],
                inherited: [
                  { hash: "a1b2c3d4", replaced: ["0badf00d", "12345678"] },
                ],
              }),
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  test("an adoption file's lineage accounts for its hashes", () => {
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([["11111111", BRANCH_A]]),
          files: [
            { file: PUBLISHED, sqlText: "SELECT 1;" },
            {
              file: "20261204_000001_33333333__adopt_published.sql",
              sqlText: renderAdoptionMigration(["aaaaaaaa"], {
                direct: ["11111111"],
                inherited: [],
              }),
            },
          ],
          published: new Set([PUBLISHED]),
        }),
      ),
    ).toEqual([]);
  });

  test("a published hash missing here means the branch is behind: not orphaned", () => {
    const mainsNewer = "20261203_000000_bbbbbbbb__mains_newer.sql";
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([["bbbbbbbb", mainsNewer]]),
          files: [{ file: PUBLISHED, sqlText: "SELECT 1;" }],
          published: new Set([PUBLISHED, mainsNewer]),
        }),
      ),
    ).toEqual([]);
  });

  test("a hash in main's own ledger is never an orphan, published or not", () => {
    // Main's database applied a migration no main ref holds (built from an
    // uncommitted or rewound migration): a re-fork copies it back, so calling
    // it an orphan would re-fork on every build.
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([
            ["cccccccc", "20261202_000000_cccccccc__mains_unpublished.sql"],
          ]),
          mainApplied: new Set(["cccccccc"]),
        }),
      ),
    ).toEqual([]);
  });

  test("a re-hashed branch data migration (same claim id) is not orphaned", () => {
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([
            ["44444444", "20261202_000000_44444444__backfill.sql"],
          ]),
          files: [
            {
              file: "20261202_000000_55555555__backfill.sql",
              sqlText: "UPDATE t SET id = id;",
            },
          ],
        }),
      ),
    ).toEqual([]);
  });

  test("a file applied and still on disk is not orphaned", () => {
    expect(
      orphanedAppliedMigrations(
        input({
          applied: new Map([["22222222", BRANCH_B]]),
          files: [{ file: BRANCH_B, sqlText: schema() }],
        }),
      ),
    ).toEqual([]);
  });

  test("a malformed file on disk throws rather than supersedes nothing", () => {
    expect(() =>
      orphanedAppliedMigrations(
        input({
          applied: new Map([["11111111", BRANCH_A]]),
          files: [
            {
              file: BRANCH_B,
              sqlText: schema().replace(/-- \S+:phase contract\n/, ""),
            },
          ],
        }),
      ),
    ).toThrow();
  });
});

describe("pendingBranchSchemaMigrations", () => {
  test("only unapplied, unpublished schema migrations with DDL", () => {
    const merge = "20261204_000002_66666666__merge.sql";
    const data = "20261204_000003_77777777__backfill.sql";
    const applied = "20261204_000004_88888888__applied.sql";
    expect(
      pendingBranchSchemaMigrations({
        applied: new Map([["88888888", applied]]),
        files: [
          // published: never the branch's
          {
            file: PUBLISHED,
            sqlText: schema(),
          },
          { file: BRANCH_B, sqlText: schema() },
          // a merge node: a snapshot header, no DDL
          {
            file: merge,
            sqlText: renderMergeSnapshotMigration({
              id: SNAP_C,
              parents: [SNAP_A, SNAP_B],
            }),
          },
          // a data migration: no snapshot header
          { file: data, sqlText: "UPDATE t SET c = 'x';" },
          { file: applied, sqlText: schema() },
        ],
        published: new Set([PUBLISHED]),
      }),
    ).toEqual([BRANCH_B]);
  });
});

describe("judgeOrphanedMigrations", () => {
  test("orphans and a pending branch schema migration: re-fork", () => {
    expect(
      judgeOrphanedMigrations(
        input({
          applied: new Map([["11111111", BRANCH_A]]),
          files: [{ file: BRANCH_B, sqlText: schema() }],
        }),
      ),
    ).toEqual({
      kind: "refork",
      orphaned: [{ hash: "11111111", file: BRANCH_A }],
      pending: [BRANCH_B],
    });
  });

  test("a built-then-deleted data migration with nothing pending is harmless", () => {
    const deleted = "20261202_000000_99999999__backfill.sql";
    expect(
      judgeOrphanedMigrations(
        input({
          applied: new Map([
            ["99999999", deleted],
            ["22222222", BRANCH_B],
          ]),
          files: [{ file: BRANCH_B, sqlText: schema() }],
        }),
      ),
    ).toEqual({
      kind: "harmless",
      orphaned: [{ hash: "99999999", file: deleted }],
    });
  });

  test("a re-stamped merge node pending alone is harmless", () => {
    const oldNode = "20261201_000000_abababab__merge.sql";
    const newNode = "20261204_000000_cdcdcdcd__merge.sql";
    expect(
      judgeOrphanedMigrations(
        input({
          applied: new Map([["abababab", oldNode]]),
          files: [
            {
              file: newNode,
              sqlText: renderMergeSnapshotMigration({
                id: SNAP_C,
                parents: [SNAP_A, SNAP_B],
              }),
            },
          ],
        }),
      ).kind,
    ).toBe("harmless");
  });

  test("no orphans: clean", () => {
    expect(
      judgeOrphanedMigrations(
        input({
          applied: new Map([["22222222", BRANCH_B]]),
          files: [{ file: BRANCH_B, sqlText: schema() }],
        }),
      ),
    ).toEqual({ kind: "clean" });
  });
});
