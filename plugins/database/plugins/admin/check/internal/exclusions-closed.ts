import type {
  Check,
  CheckResult,
} from "@plugins/framework/plugins/tooling/core";
import {
  buildEnrichedTree,
  codegenPassOver,
} from "@plugins/framework/plugins/tooling/plugins/codegen/core";
import { getFacet } from "@plugins/plugin-meta/plugins/facets/core";
import { contributionsFacetDef } from "@plugins/plugin-meta/plugins/facets/plugins/contributions/core";
import {
  askSchemaFiles,
  splitSchemaAnswers,
} from "@plugins/database/plugins/migrations/plugins/schema-question/core";
import {
  APP_SCHEMA,
  describeKeptLinks,
  keptLinksToLeftOut,
  type CatalogForeignKey,
  type SchemaCatalog,
} from "@plugins/database/plugins/admin/server";
import type { FkAnswer } from "./fks.question";

const ID = "admin:exclusions-closed";
const QUESTION = new URL("./fks.question.ts", import.meta.url).href;

// The server contribution kinds' debug names (`defineServerContribution`),
// which the contributions facet reports as `slotId`; each entry's doc label is
// the table name (their `docLabel`).
const KINDS = {
  fork: "fork-data-exclusion",
  backup: "backup-data-exclusion",
  keep: "fork-data-keep",
} as const;

/**
 * No kept table may have a foreign key to a table whose rows a fork or a backup
 * leaves out: `pg_restore` re-adds the constraint after loading the data, so
 * the first kept row pointing at a left-out one fails the restore.
 *
 * Read from THIS checkout — its drizzle tables (loaded the way drizzle-kit
 * loads them, by the schema question host) and its `ExcludeFromFork` /
 * `ExcludeFromBackup` declarations (the contributions facet, machine barrels
 * included) — never from a database. So a table added with a foreign key into
 * a left-out one fails in the change that adds it, not hours later in every
 * other branch's fork of main once main has migrated it (2026-11-26
 * `mail_thread_bodies`, 2026-11-30 `mail_thread_enrichments`, both refused by
 * the fork itself). The fork no longer refuses: by then a link like this is
 * drift between the source's schema and the forking checkout, and it leaves
 * the linking table out too (`ForkPlan.leftOutForLinks`). This check is what
 * keeps that path drift-only.
 *
 * No flaw: which rows a fork may drop is a per-table decision of its owner
 * (`reason` required), and a foreign key may cross plugins, so the two can only
 * be checked against each other across the whole schema.
 */
export const exclusionsClosed: Check = {
  id: ID,
  description:
    "no kept table has a foreign key to a table whose rows ExcludeFromFork / ExcludeFromBackup leave out (pg_restore would fail re-adding it), and no table is declared both ExcludeFromFork and KeepInFork",
  async run(ctx): Promise<CheckResult> {
    const repo = await ctx.repo();
    const probe = await askSchemaFiles<FkAnswer>(repo, {
      name: ID,
      module: QUESTION,
    });
    if (probe.kind === "probe-failed")
      return { ok: false, message: probe.message };
    const { loaded, loadFailures } = splitSchemaAnswers(probe.answers);
    if (loadFailures.length > 0)
      return {
        ok: false,
        message:
          `${loadFailures.length} schema file(s) failed to load, so their foreign keys were not inspected:\n  ` +
          loadFailures.map((f) => `${f.file} — ${f.error}`).join("\n  "),
      };

    const tables = new Set<string>();
    const foreignKeys = new Map<string, CatalogForeignKey>();
    for (const [, answer] of loaded)
      for (const t of answer) {
        tables.add(t.table);
        for (const fk of t.foreignKeys) {
          tables.add(fk.references);
          if (fk.references === t.table) continue;
          foreignKeys.set(`${t.table}\0${fk.constraint}`, {
            table: t.table,
            constraint: fk.constraint,
            references: fk.references,
          });
        }
      }
    if (tables.size === 0)
      return {
        ok: false,
        message:
          "No drizzle table was found in any schema file, so no exclusion could be checked — a tooling failure, not a clean pass.",
      };
    const catalog: SchemaCatalog = {
      schemas: [
        {
          name: APP_SCHEMA,
          tables: [...tables].sort(),
          partitions: {},
          foreignKeys: [...foreignKeys.values()],
          tableBytes: {},
          bytes: 0,
          fromExtension: false,
        },
      ],
    };

    const declared = { fork: new Set<string>(), backup: new Set<string>() };
    const keptInFork = new Set<string>();
    const tree = await buildEnrichedTree(codegenPassOver(repo));
    for (const node of tree.byDir.values()) {
      const facet = getFacet(node, contributionsFacetDef);
      if (!facet) continue;
      for (const c of facet.runtime) {
        if (c.kind === "slot" || !c.doc.label) continue;
        if (c.slotId === KINDS.fork) declared.fork.add(c.doc.label);
        else if (c.slotId === KINDS.backup) declared.backup.add(c.doc.label);
        else if (c.slotId === KINDS.keep) keptInFork.add(c.doc.label);
      }
    }
    if (declared.fork.size === 0 || declared.backup.size === 0)
      return {
        ok: false,
        message: `No ${declared.fork.size === 0 ? KINDS.fork : KINDS.backup} contribution was found in the enriched plugin tree — this repo declares several, so the scan read nothing it should have.`,
      };

    const problems: string[] = [];
    for (const what of ["fork", "backup"] as const) {
      const links = keptLinksToLeftOut(catalog, [...declared[what]].sort());
      if (links.length > 0) problems.push(describeKeptLinks(what, links));
    }
    // A table declared both ways has no answer: the fork leaves its rows out
    // while its KeepInFork says every fork needs them.
    const both = [...keptInFork].filter((t) => declared.fork.has(t)).sort();
    if (both.length > 0)
      problems.push(
        `Declared both ExcludeFromFork and KeepInFork, so the fork's answer contradicts one of them: ${both.join(", ")}. Keep the one that is true and delete the other.`,
      );
    if (problems.length === 0) return { ok: true };
    return {
      ok: false,
      message: problems.join("\n\n"),
      hint: "Declare the linking table's rows left out too (ExcludeFromFork / ExcludeFromBackup beside the existing declaration, with its reason), or make the link a plain id column with no foreign key.",
    };
  },
};
