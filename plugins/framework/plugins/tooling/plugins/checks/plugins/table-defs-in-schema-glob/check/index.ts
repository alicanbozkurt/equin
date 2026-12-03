import type TS from "typescript";
import type { Check } from "@plugins/framework/plugins/tooling/core";
import {
  listCandidateSources,
  sliceCheckThread,
  sourceAnalysis,
} from "@plugins/framework/plugins/tooling/plugins/checks/core";
import {
  fileTargetUses,
  formatUnreadable,
  type Collected,
  type ExportRef,
  type ParsedFile,
  type CandidatesFor,
  type SourceAnalysis,
  type TargetUse,
  type Unreadable,
} from "@plugins/framework/plugins/tooling/plugins/checks/plugins/source-analysis/core";
import { schemaFilesIn } from "@plugins/database/plugins/migrations/core";
import { IMPERATIVE_PUBLIC_TABLE_CONSTS } from "@plugins/database/plugins/derived-views/core";
import {
  canHoldFactory,
  classifyTableCall,
  isOutsideSchemaGlob,
  membersReadAt,
  namespaceHolding,
  PG_CORE,
  PG_TABLE,
  DRIZZLE_BUILDERS,
} from "./scan";

// Every table drizzle-kit migrates must be defined in a schema-glob file. A
// table is built by drizzle's `pgTable(…)`, or by any function that calls it —
// a table FACTORY (defineEntity, defineTriggerEvent, defineLink, …). The
// factories are DERIVED, never listed: every function whose body builds a
// table is one, and every function whose body calls a factory is one too
// (followed to a fixpoint through every import, alias and barrel by the
// source analysis). A list of names missed the generic call form
// `defineTriggerEvent<T>(…)`, so a trigger table outside the glob passed and
// failed the build at boot (claude.quota-available, 2026-12-03);
// the next factory written is covered with no registration.

let tsPromise: Promise<typeof TS> | undefined;
function loadTs(): Promise<typeof TS> {
  return (tsPromise ??= import("typescript").then((m) => m.default));
}

const IMPERATIVE_NAME_CONSTS: ReadonlySet<string> = new Set(
  IMPERATIVE_PUBLIC_TABLE_CONSTS,
);

/** A table-building call found, and the factory it calls (`null`: one of drizzle's builders). */
interface FoundCall {
  file: ParsedFile;
  call: TS.CallExpression;
  factory: string | null;
  /** Drizzle's `pgTable` itself — the only call an imperative read handle exempts. */
  isPgTable: boolean;
}

/**
 * A derived table factory: the top-level `name` of `rel`. With `members`,
 * `name` is a namespace object holding factories under those keys
 * (`Attachments = { defineLink }`), so `Attachments.defineLink(…)` builds a
 * table and `Attachments.Link…` does not.
 */
interface Factory {
  key: string;
  rel: string;
  name: string;
  members: Set<string> | null;
}

export interface TableDefsScan {
  /** Module-level table definitions outside the schema glob, as `path:line:text`. */
  offenders: string[];
  unreadable: Unreadable[];
  /** Every factory derived, as `path#name` (a namespace: `path#name.{members}`). */
  factories: string[];
}

/**
 * Derive every table factory and judge every table-building call. Pure over
 * the analysis: `candidatesFor` selects files by a `git grep` pattern.
 */
export async function scanTableDefs(
  ts: typeof TS,
  analysis: SourceAnalysis,
  candidatesFor: CandidatesFor,
  globFiles: ReadonlySet<string>,
): Promise<TableDefsScan> {
  const offenders = new Map<string, string>();
  const unreadable: Unreadable[] = [];
  const factories = new Map<string, Factory>();
  const seen = new Set<TS.CallExpression>();
  let pending = new Set<Factory>();

  /** Register a factory (or a namespace's new member) and (re)scan its uses. */
  const addFactory = (rel: string, name: string, member: string | null) => {
    const key = `${rel}#${name}`;
    let f = factories.get(key);
    if (f === undefined) {
      f = { key, rel, name, members: member === null ? null : new Set() };
      factories.set(key, f);
    } else if (member === null || f.members === null || f.members.has(member))
      return;
    if (member !== null) f.members?.add(member);
    pending.add(f);
  };

  /** Keep uses: calls to classify, namespaces and local renames to follow, the rest unreadable. */
  const keep = async (
    uses: Collected<TargetUse<string>>,
    found: FoundCall[],
  ): Promise<void> => {
    for (const u of uses.unreadable) {
      if (!canHoldFactory(u.site.rel)) continue;
      const file = await analysis.file(u.site.rel);
      if (file === null) throw new Error(`${u.site.rel}: not in the file set`);
      const held = namespaceHolding(ts, file, u.site.line, u.text);
      if (held.length > 0) {
        for (const ns of held) addFactory(u.site.rel, ns.name, ns.member);
        continue;
      }
      // A namespace factory's object read ONLY for its other members on this
      // line (`Attachments.Link.getContributions()`) calls no factory.
      const isNamespace = [...factories.values()].some(
        (f) => f.members !== null && f.name === u.text,
      );
      const members = membersReadAt(ts, file, u.site.line, u.text);
      if (
        isNamespace &&
        members !== null &&
        members.length > 0 &&
        members.every((m) => !namespaceMembers().has(m))
      )
        continue;
      unreadable.push(u);
    }
    for (const u of uses.found) {
      if (!canHoldFactory(u.file.rel)) continue;
      if (u.kind === "reexport-all") {
        // A repo module re-exporting drizzle's pg-core is not followed by usesOf.
        if (u.specifier === PG_CORE)
          unreadable.push({
            site: u.site,
            reason: `"${PG_CORE}" is re-exported whole, so its table builders cannot be followed; import them from "${PG_CORE}" where they are used.`,
            text: u.specifier,
          });
        continue;
      }
      const f = factories.get(u.key);
      if (u.kind === "reexport") {
        if (f === undefined)
          unreadable.push({
            site: u.site,
            reason: `drizzle's \`${u.exported}\` is re-exported as \`${u.as}\`; import it from "${PG_CORE}" where it is used.`,
            text: u.as,
          });
        // `export { make as defineX }` in the factory's own file: the alias is
        // what importers name (usesOf follows re-exports of an exported one).
        else if (u.file.rel === f.rel && u.as !== f.name) {
          if (f.members === null) addFactory(f.rel, u.as, null);
          else for (const m of f.members) addFactory(f.rel, u.as, m);
        }
        continue;
      }
      if (seen.has(u.call)) continue;
      if (
        f?.members != null &&
        (u.kind !== "member-call" || !f.members.has(u.member))
      )
        continue;
      seen.add(u.call);
      found.push({
        file: u.file,
        call: u.call,
        factory: f === undefined ? null : f.key,
        isPgTable: f === undefined && u.key === PG_TABLE,
      });
    }
  };
  const namespaceMembers = () => {
    const all = new Set<string>();
    for (const f of factories.values())
      for (const m of f.members ?? []) all.add(m);
    return all;
  };

  // Round 0: drizzle's own builders, imported from drizzle-orm/pg-core.
  let calls: FoundCall[] = [];
  for (const c of await candidatesFor(DRIZZLE_BUILDERS.join("|"))) {
    if (!canHoldFactory(c.rel)) continue;
    const file = await analysis.file(c.rel);
    if (file === null) continue;
    await keep(
      fileTargetUses(ts, file, {
        imported: (spec, exported) =>
          spec === PG_CORE && DRIZZLE_BUILDERS.includes(exported)
            ? exported
            : undefined,
        isTargetModule: (spec) => spec === PG_CORE,
      }),
      calls,
    );
    await sliceCheckThread();
  }

  while (calls.length > 0 || pending.size > 0) {
    for (const { file, call, factory, isPgTable } of calls) {
      const c = classifyTableCall(
        ts,
        file,
        call,
        isPgTable,
        IMPERATIVE_NAME_CONSTS,
      );
      if (c.kind === "imperative-handle") continue;
      if (c.kind === "unreadable") unreadable.push(c.unreadable);
      else if (c.kind === "factory") addFactory(file.rel, c.name, null);
      else if (isOutsideSchemaGlob(file.rel, globFiles)) {
        const { line } = file.sf.getLineAndCharacterOfPosition(
          call.getStart(file.sf),
        );
        const text = file.sf.text.split("\n")[line]?.trimEnd() ?? "";
        const via = factory === null ? "" : `   (a table, built by ${factory})`;
        offenders.set(
          `${file.rel}:${line + 1}`,
          `${file.rel}:${line + 1}:${text}${via}`,
        );
      }
    }
    const round = [...pending];
    pending = new Set();
    const next: FoundCall[] = [];
    const exported: Record<string, ExportRef> = {};
    for (const f of round) {
      const b = await analysis.exportedBinding(f.rel, f.name);
      if (b.kind === "read" && b.value.kind === "declaration")
        exported[f.key] = { rel: f.rel, name: f.name };
      else {
        const file = await analysis.file(f.rel);
        if (file === null) throw new Error(`${f.rel}: not in the file set`);
        await keep(
          fileTargetUses(ts, file, {
            imported: () => undefined,
            isTargetModule: () => false,
            local: (name) => (name === f.name ? f.key : undefined),
          }),
          next,
        );
      }
    }
    if (Object.keys(exported).length > 0)
      await keep(await analysis.usesOf(exported, candidatesFor), next);
    calls = next;
  }

  return {
    offenders: [...offenders.values()].sort(),
    unreadable,
    factories: [...factories.values()]
      .map((f) =>
        f.members === null
          ? f.key
          : `${f.key}.{${[...f.members].sort().join(",")}}`,
      )
      .sort(),
  };
}

const check: Check = {
  id: "table-defs-in-schema-glob",
  description:
    "Every table defined at module evaluation — a `pgTable(…)` call, or a call of any function that builds one (table factories are derived from the syntax tree, through every import and barrel, never listed) — must live in a drizzle schema-glob file, or it silently vanishes from migration generation",
  async run(ctx) {
    const [ts, analysis, repo] = await Promise.all([
      loadTs(),
      sourceAnalysis(ctx),
      ctx.repo(),
    ]);
    const globFiles = new Set(schemaFilesIn(repo));
    const { offenders, unreadable } = await scanTableDefs(
      ts,
      analysis,
      (grepArg) => listCandidateSources({ grepArg }),
      globFiles,
    );
    if (offenders.length === 0 && unreadable.length === 0) return { ok: true };
    const lines = [
      ...offenders,
      ...[
        ...new Set(unreadable.map((u) => `unreadable: ${formatUnreadable(u)}`)),
      ],
    ];
    return {
      ok: false,
      message: `${offenders.length} table definition(s) outside a drizzle schema file, ${unreadable.length} spot(s) could not be read:\n    ${lines.join("\n    ")}`,
      hint: "drizzle-kit only discovers tables in `server/**/internal/tables.ts`, `tables-*.ts`, `schema.ts`, or `schema-*.ts`. A table built at module level anywhere else — by `pgTable` or by any function that builds one (defineEntity, defineTriggerEvent, defineLink, …) — gets no migration: the build says nothing changed and the backend refuses at boot (or drizzle emits a spurious DROP). Move the definition into a schema file (rename the file to `tables-<name>.ts`). A `pgTable(<CONST>, …)` read handle on an imperatively created table (`IMPERATIVE_PUBLIC_TABLES`) is exempt. An `unreadable:` line is code the check cannot follow — rewrite it as the reason says.",
    };
  },
};

export default check;
