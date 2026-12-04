import type { ReactElement } from "react";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { Placeholder } from "@plugins/primitives/plugins/css/plugins/placeholder/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { Inset } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { ScrollSentinel } from "./scroll-sentinel";
import type { InfiniteScrollHandle } from "./use-infinite-scroll";

export interface InfiniteScrollFooterProps {
  handle: InfiniteScrollHandle;
  loadingLabel?: string;
  errorLabel?: string;
  /**
   * The list stops here and cannot page further (a bounded scroll at its
   * cap): `shown` rows, and what the user can do about it (`hint`, a
   * user-facing clause — "narrow the filter to see the rest"). Said at the end
   * of the rows, so a list that stopped is never read as a list that ended.
   */
  truncated?: false | { shown: number; hint: string };
  /**
   * The list says its own end (a DataView's tail line, `footnote` given a
   * function): no spinner nor Retry here — only the sentinel, and the
   * truncation line.
   */
  statusless?: boolean;
}

/**
 * The single reusable infinite-scroll footer: a "loading more" spinner while a
 * page is fetching, a "couldn't load more" placeholder + Retry when the last
 * next-page fetch errored, and the observer sentinel (hidden while errored, so
 * it never re-arms behind the Retry button), and — for a list that cannot page
 * past its end — the line saying so. Pair with `useInfiniteScroll`.
 */
export function InfiniteScrollFooter({
  handle,
  loadingLabel = "Loading…",
  errorLabel = "Couldn't load more.",
  truncated = false,
  statusless = false,
}: InfiniteScrollFooterProps): ReactElement {
  const {
    isFetchingNextPage,
    isFetchNextPageError,
    hasNextPage,
    sentinelRef,
    watchesFetch,
    retry,
  } = handle;
  return (
    <>
      {/* First, right under the rows: what is drawn below it (the spinner,
          a list's own end line) never pushes it out of view, which would
          read as the user scrolling away (`stopFetching`). */}
      <ScrollSentinel
        sentinelRef={sentinelRef}
        // Kept while a page loads when its leaving matters (`stopFetching`).
        show={
          (hasNextPage || (watchesFetch && isFetchingNextPage)) &&
          !isFetchNextPageError
        }
      />
      {isFetchingNextPage && !statusless && (
        <Center axis="horizontal">
          <Loading variant="spinner" label={loadingLabel} />
        </Center>
      )}
      {isFetchNextPageError && !statusless && (
        <Center axis="horizontal">
          <Inset pad="sm">
            <Placeholder
              tone="error"
              actionAt="stacked"
              action={{ label: "Retry", run: () => retry() }}
            >
              {errorLabel}
            </Placeholder>
          </Inset>
        </Center>
      )}
      {truncated !== false && (
        // In an app sidebar's icon rail (`rail:`) the notice is the peek's:
        // the rail lists glyphs.
        <Center axis="horizontal" className="rail:hidden">
          <Inset pad="sm">
            <Placeholder>
              {`Showing the first ${truncated.shown} — ${truncated.hint}.`}
            </Placeholder>
          </Inset>
        </Center>
      )}
    </>
  );
}
