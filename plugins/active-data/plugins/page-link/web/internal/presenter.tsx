import { rowOrStale, useLive } from "@plugins/network/plugins/live/web";
import { pagesTree, pageData } from "@plugins/page/plugins/editor/core";
import { PageIcon } from "@plugins/page/plugins/editor/web";
import {
  blockDetailPane,
  pageDetailPane,
  useBlockTarget,
  useBlockTargetTitle,
} from "@plugins/apps/plugins/pages/plugins/page-tree/web";
import {
  paneTarget,
  type PaneTarget,
} from "@plugins/primitives/plugins/pane/web";
import type { IdReferentState } from "@plugins/ids/web";

/**
 * The block presenter's referent read — what the chip shows: the page's title,
 * or "<page title> › <block type>" for a content block, led by the page's own
 * icon. Pages and content blocks share one id space; the target says which
 * one this is (page-tree's `useBlockTarget`: a page id answered from its live
 * page row, a content block by one reverse lookup fired only on a miss, so a
 * transcript full of page links costs no lookup).
 */
export function useBlockReferent(blockId: string): IdReferentState {
  const target = useBlockTarget(blockId);
  const title = useBlockTargetTitle(target);
  const opens = target.kind === "page" || target.kind === "block";
  const page = rowOrStale(
    useLive(pagesTree, { id: opens ? target.pageId : null }),
  );
  if (target.kind === "pending") return { status: "loading" };
  if (target.kind === "missing") return { status: "missing" };
  if (target.kind === "error") return { status: "failed", error: target.error };
  if (title === undefined || page === undefined) return { status: "loading" };
  return {
    status: "found",
    title,
    // `icon-auto`: the chip's slot owns the glyph size (PageIcon otherwise
    // defaults to a fixed size-4, which would override it).
    leading: <PageIcon icon={pageData(page).icon} className="icon-auto" />,
  };
}

/**
 * The pane of what a block id names: a page id its page, a content-block id
 * the block view (that block as a page of its own). Which one is decided by
 * the id's page row; an id that is no page (or not read yet) is a content
 * block, whose view resolves its own page.
 */
export function useBlockPaneById(blockId: string): PaneTarget {
  const isPage = rowOrStale(useLive(pagesTree, { id: blockId })) !== undefined;
  return isPage
    ? paneTarget(pageDetailPane, { pageId: blockId })
    : paneTarget(blockDetailPane, { blockId });
}
