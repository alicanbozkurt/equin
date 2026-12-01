/**
 * Real-DB suite for the batched page search-doc builder (`buildPageSearchDocs`),
 * against a throwaway Postgres with the real migration chain.
 *
 * What it pins (task-1795733365-mx7rt1: the boot backfill read every page's
 * blocks one page at a time, two queries per page):
 *  - every page's doc equals the one derived from that page's own rows read
 *    alone (the per-page path it replaced), across several runs of pages;
 *  - a trashed or absent page maps to `null`; a page with no content keeps an
 *    empty body; a trashed content block is not in the body;
 *  - repeated ids are derived once.
 *
 * Run: `./equin test plugins/apps/plugins/pages/plugins/content-search`
 * (requires the running embedded cluster — `./equin build` first).
 */

import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { and, eq, sql } from "drizzle-orm";
import { type TestDb } from "@plugins/database/plugins/db-test-fixture/server/testing";
import { createMigratedTestDb } from "@plugins/database/plugins/db-test-fixture/plugins/migrated/server/testing";
import { collectContributions } from "@plugins/framework/plugins/server-core/core";
import {
  defineBlock,
  pageBlockHandle,
  textBlockSchema,
} from "@plugins/page/plugins/editor/core";
import {
  deleteBlocksSubtree,
  Editor,
  liveBlocks,
  PAGE_BLOCK_TYPE,
} from "@plugins/page/plugins/editor/server";
import { buildPageSearchDocs } from "./reindex-page";
import { derivePageSearchDoc, type BuiltPageSearchDoc } from "./search-doc";

let t: TestDb;

// Stand-in for `page/text`, so the real trash write knows the content rows.
const textBlockStub = defineBlock({
  type: "text",
  schema: textBlockSchema({}),
  empty: () => ({ text: [] }),
});

/** More pages than one read takes (50), so the build spans three runs. */
const PAGE_COUNT = 120;
const pageId = (i: number) => `page-${String(i).padStart(3, "0")}`;
const EMPTY = pageId(0);
const TRASHED = pageId(1);
const ABSENT = "page-absent";

const q = (s: string) => `'${s.replace(/'/g, "''")}'`;
const runs = (text: string) => JSON.stringify({ text: [{ text }] });

beforeAll(async () => {
  t = await createMigratedTestDb({ prefix: "pages_search_docs_test" });
  collectContributions([
    {
      id: "pages-search-docs-test",
      contributions: [
        Editor.BlockData(pageBlockHandle),
        Editor.BlockData(textBlockStub),
      ],
    },
  ]);
  const rows: string[] = [];
  for (let i = 0; i < PAGE_COUNT; i++) {
    const id = pageId(i);
    rows.push(
      `(${q(id)}, NULL, NULL, 'page', ${q(JSON.stringify({ title: `Title ${i}`, icon: null }))}::jsonb, ${q(`a${id}`)})`,
    );
    if (id === EMPTY) continue;
    // Content counts vary per page, so the grouping is exercised.
    for (let j = 0; j < (i % 4) + 1; j++)
      rows.push(
        `(${q(`${id}-c${j}`)}, ${q(id)}, ${q(id)}, 'text', ${q(runs(`body ${i}.${j}`))}::jsonb, ${q(`a${j}`)})`,
      );
  }
  // A trashed content block in a live page: not in its body.
  rows.push(
    `(${q(`${pageId(2)}-gone`)}, ${q(pageId(2))}, ${q(pageId(2))}, 'text', ${q(runs("trashed words"))}::jsonb, 'z')`,
  );
  await t.db.execute(
    sql.raw(
      `INSERT INTO page_blocks (id, page_id, parent_id, type, data, rank) VALUES ${rows.join(",\n")}`,
    ),
  );
  // Trashed through the real write (a trash entry per gesture).
  await deleteBlocksSubtree([TRASHED], t.db);
  await deleteBlocksSubtree([`${pageId(2)}-gone`], t.db);
});

afterAll(async () => {
  await t.drop();
});

/** The per-page path this replaced: the page row, then its content, alone. */
async function derivedAlone(id: string): Promise<BuiltPageSearchDoc | null> {
  const [page] = await t.db
    .select({ data: liveBlocks.data })
    .from(liveBlocks)
    .where(and(eq(liveBlocks.id, id), eq(liveBlocks.type, PAGE_BLOCK_TYPE)));
  if (!page) return null;
  const content = await t.db
    .select({ type: liveBlocks.type, data: liveBlocks.data })
    .from(liveBlocks)
    .where(eq(liveBlocks.pageId, id));
  return derivePageSearchDoc(id, page, content);
}

async function collect(
  ids: readonly string[],
): Promise<{ runs: number; built: Map<string, BuiltPageSearchDoc | null> }> {
  const built = new Map<string, BuiltPageSearchDoc | null>();
  let count = 0;
  for await (const run of buildPageSearchDocs(ids, t.db)) {
    count++;
    for (const [id, doc] of run) {
      expect(built.has(id)).toBe(false);
      built.set(id, doc);
    }
  }
  return { runs: count, built };
}

describe("buildPageSearchDocs", () => {
  test("every page's doc equals the one derived from its own rows alone", async () => {
    const ids = [
      ...Array.from({ length: PAGE_COUNT }, (_, i) => pageId(i)),
      ABSENT,
    ];
    const { runs: count, built } = await collect(ids);
    expect(count).toBe(Math.ceil(ids.length / 50));
    expect([...built.keys()].sort()).toEqual([...ids].sort());
    for (const id of ids) expect(built.get(id)).toEqual(await derivedAlone(id));
  });

  test("trashed and absent pages are null; an empty page has an empty body", async () => {
    const { built } = await collect([TRASHED, ABSENT, EMPTY, pageId(2)]);
    expect(built.get(TRASHED)).toBeNull();
    expect(built.get(ABSENT)).toBeNull();
    expect(built.get(EMPTY)?.doc.body).toBe("");
    expect(built.get(EMPTY)?.doc.title).toBe("Title 0");
    expect(built.get(pageId(2))?.doc.body).toBe("body 2.0\nbody 2.1\nbody 2.2");
  });

  test("a repeated id is derived once", async () => {
    const { runs: count, built } = await collect([
      pageId(5),
      pageId(5),
      pageId(6),
    ]);
    expect(count).toBe(1);
    expect([...built.keys()]).toEqual([pageId(5), pageId(6)]);
  });

  test("no ids, no read", async () => {
    expect((await collect([])).runs).toBe(0);
  });
});
