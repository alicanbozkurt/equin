import { and, eq, inArray } from "drizzle-orm";
import { db, type DbExecutor } from "@plugins/database/server";
import {
  liveBlocks,
  PAGE_BLOCK_TYPE,
} from "@plugins/page/plugins/editor/server";
import {
  upsertSearchDocs,
  deleteSearchDocs,
} from "@plugins/search/plugins/engine/server";
import {
  derivePageSearchDoc,
  SOURCE,
  type BuiltPageSearchDoc,
} from "./search-doc";

// Read a set of pages' blocks and derive each one's search document
// (`search-doc.ts`), yielding one map per run of at most `PAGES_PER_READ`
// pages, each run read in TWO queries whatever its size: the page blocks (the
// `type="page"` rows whose id is a pageId) and all of their content blocks
// (`pageId in run`), grouped in memory.
//
// A page whose page block is gone (deleted or trashed between a
// blocksChanged emit / backfill enumeration and this read) maps to `null` —
// the caller wipes its doc.
//
// Batched because the boot backfill derives every page: per page, it was two
// round trips each (528 sequential queries for main's 264 pages, the op-rate
// reports of task-1795733365-mx7rt1). Runs keep one read's rows bounded
// (~90 content blocks a page on main today, ~4.5k rows a read) and let the
// caller write each run before reading the next.
const PAGES_PER_READ = 50;

export async function* buildPageSearchDocs(
  pageIds: readonly string[],
  exec: DbExecutor,
): AsyncGenerator<Map<string, BuiltPageSearchDoc | null>> {
  const unique = [...new Set(pageIds)];
  for (let i = 0; i < unique.length; i += PAGES_PER_READ)
    yield await buildRun(unique.slice(i, i + PAGES_PER_READ), exec);
}

async function buildRun(
  ids: readonly string[],
  exec: DbExecutor,
): Promise<Map<string, BuiltPageSearchDoc | null>> {
  // Only `data` is read (the page's title + icon), so that is all this projects.
  const pageRows = await exec
    .select({ id: liveBlocks.id, data: liveBlocks.data })
    .from(liveBlocks)
    .where(
      and(
        inArray(liveBlocks.id, [...ids]),
        eq(liveBlocks.type, PAGE_BLOCK_TYPE),
      ),
    );
  const pageBlocks = new Map(pageRows.map((r) => [r.id, r]));

  // A trashed page reads as gone here, so the caller wipes its search doc — the
  // trash-time deindex (OnTrash) plus this steady-state path both drop it.
  const live = ids.filter((id) => pageBlocks.has(id));
  const contentByPage = new Map<string, { type: string; data: unknown }[]>(
    live.map((id) => [id, []]),
  );
  if (live.length > 0) {
    const contentRows = await exec
      .select({
        pageId: liveBlocks.pageId,
        type: liveBlocks.type,
        data: liveBlocks.data,
      })
      .from(liveBlocks)
      .where(inArray(liveBlocks.pageId, live));
    for (const row of contentRows) {
      if (row.pageId === null) continue;
      contentByPage.get(row.pageId)?.push(row);
    }
  }

  const built = new Map<string, BuiltPageSearchDoc | null>();
  for (const id of ids) {
    const pageBlock = pageBlocks.get(id);
    built.set(
      id,
      pageBlock
        ? derivePageSearchDoc(id, pageBlock, contentByPage.get(id)!)
        : null,
    );
  }
  return built;
}

// Rebuild the search documents of a set of pages (the steady-state
// `blocksChanged`-triggered path, and a restore). Diff-free upsert
// (replace-on-conflict), so re-running is idempotent; a delete self-heals a
// reindex racing a page delete. Each upserted doc carries the content
// fingerprint in `metadata`, which the boot backfill reads back to decide what
// it can skip.
export async function reindexPagesSearch(
  pageIds: readonly string[],
): Promise<void> {
  for await (const built of buildPageSearchDocs(pageIds, db)) {
    const gone = [...built].filter(([, b]) => b === null).map(([id]) => id);
    await deleteSearchDocs(SOURCE, gone);
    await upsertSearchDocs(
      [...built.values()].flatMap((b) => (b ? [b.doc] : [])),
    );
  }
}
