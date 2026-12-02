import { Grid } from "@plugins/primitives/plugins/css/plugins/grid/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { ResourceErrorInline } from "@plugins/network/plugins/live/plugins/live-state/web";
import { useLive } from "@plugins/network/plugins/live/web";
import { useBrowserNav } from "@plugins/apps/plugins/browser/plugins/shell/web";
import {
  browserBookmarks,
  type BookmarkRow,
} from "@plugins/apps/plugins/browser/plugins/bookmarks/web";
import { LinkTile } from "./link-tile";

/**
 * The pins grid: every bookmark in the live `browserBookmarks` collection's
 * default window (oldest first), with a "Show more" that grows it when it is
 * full. There is no hardcoded list: the default pins (Google, equin.ai,
 * Wikipedia) are seeded as bookmarks by a data migration, so the user can
 * remove them. While the bookmarks load the grid is empty and a failed read is
 * said under it.
 */
export function Pins() {
  const { navigate } = useBrowserNav();
  const result = useLive(browserBookmarks);

  const grid = (bookmarks: BookmarkRow[]) => (
    <Grid minCellWidth="5.5rem" gap="sm">
      {bookmarks.map((b) => (
        <LinkTile
          key={b.id}
          url={b.url}
          label={b.title}
          onClick={() => navigate(b.url)}
        />
      ))}
    </Grid>
  );

  switch (result.status) {
    case "loading":
      return grid([]);
    case "error":
      return (
        <Stack gap="sm">
          {grid([])}
          <ResourceErrorInline
            variant="inline"
            subject="bookmarks"
            error={result.error}
            refetch={result.refetch}
          />
        </Stack>
      );
    case "ready":
      break;
  }
  return (
    <Stack gap="sm">
      {grid(result.data)}
      {/* A grow in flight reports `canGrow: false` (the grown window's size is
      not known yet), so the button stays up — loading — while `growing`. */}
      {(result.canGrow || result.growing) && (
        <Button
          variant="ghost"
          loading={result.growing}
          onClick={result.loadMore}
        >
          Show more
        </Button>
      )}
    </Stack>
  );
}
