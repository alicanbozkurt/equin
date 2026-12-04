import type { ReactNode } from "react";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { ControlPanel } from "@plugins/primitives/plugins/css/plugins/control-panel/web";
import { ControlSizeProvider } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { IconButton } from "@plugins/primitives/plugins/icon-button/web";
import {
  ResourceErrorInline,
  useCombinedResources,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { formatRelativeTime } from "@plugins/primitives/plugins/relative-time/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  useThreadProgress,
  useThreadRuns,
} from "@plugins/conversations/plugins/agent-thread/web";
import type { ThreadRun } from "@plugins/conversations/plugins/agent-thread/core";
import {
  PLACES_ASK_PROFILE,
  placesPicks,
} from "@plugins/apps/plugins/places/plugins/ask/core";
import type {
  Place,
  PlaceSearchHistoryEntry,
  PlaceTag,
} from "@plugins/apps/plugins/places/plugins/places-core/core";
import {
  useDeletePlaceSearch,
  usePlaceSearchHistory,
} from "@plugins/apps/plugins/places/plugins/places-core/web";
import { questionOfTitle } from "../internal/use-ask";
import { googleResultVisual } from "../internal/google-result";
import { placeVisual } from "../internal/place-visual";
import { PlaceGlyph } from "./place-glyph";
import { recentOf } from "../internal/recent";

const questionIcon = symbol("forum");
const removeIcon = symbol("close");
const RESULTS = [placesPicks];

/** How many recent entries the search panel lists. */
const RECENT_SHOWN = 5;

/**
 * "Recent" in the search panel (with nothing typed), newest first: the Ask
 * Sonnet runs (each its question, where it stands and when it was asked —
 * picking one reopens it in the side card, a closed one too: replying
 * resumes it) and the Google places opened from a search (each its name and
 * the query that found it — picking one opens its card again; one saved since
 * says so and opens as your place; × removes it). A typed query is never an
 * entry: one you opened nothing from is noise, and the query of one you did
 * rides on the place. Nothing before the first.
 *
 * Panel rows, not a DataView: a short, fixed picker inside the search popover
 * (like "Your places" above it); the questions' full list lives in the Agent
 * Manager.
 */
export function RecentHistory({
  tags,
  savedByGoogleId,
  onOpenRun,
  onOpenRecent,
}: {
  tags: readonly PlaceTag[];
  savedByGoogleId: ReadonlyMap<string, Place>;
  onOpenRun: (conversationId: string) => void;
  onOpenRecent: (entry: PlaceSearchHistoryEntry) => void;
}): ReactNode {
  const read = useCombinedResources({
    runs: useThreadRuns(PLACES_ASK_PROFILE, { limit: RECENT_SHOWN }),
    opened: usePlaceSearchHistory(RECENT_SHOWN),
  });
  if (
    read.status === "ready" &&
    read.data.runs.length === 0 &&
    read.data.opened.length === 0
  ) {
    return null;
  }
  return (
    <ControlPanel.Section label="Recent">
      {read.status === "loading" ? (
        <Loading variant="rows" count={2} />
      ) : read.status === "error" ? (
        <ResourceErrorInline
          variant="block"
          subject="your recent searches"
          error={read.error}
          refetch={read.refetch}
        />
      ) : (
        recentOf(read.data.runs, read.data.opened, RECENT_SHOWN).map((e) =>
          e.kind === "question" ? (
            <QuestionRow key={e.run.id} run={e.run} onOpenRun={onOpenRun} />
          ) : (
            <OpenedRow
              key={e.entry.id}
              entry={e.entry}
              tags={tags}
              saved={savedByGoogleId.get(e.entry.googlePlaceId)}
              onOpen={onOpenRecent}
            />
          ),
        )
      )}
    </ControlPanel.Section>
  );
}

function QuestionRow({
  run,
  onOpenRun,
}: {
  run: ThreadRun;
  onOpenRun: (conversationId: string) => void;
}): ReactNode {
  return (
    <ControlPanel.Row
      icon={<Icon icon={questionIcon} />}
      trailing={<RunMeta run={run} />}
      onSelect={() => onOpenRun(run.id)}
    >
      {run.title === null ? "Untitled question" : questionOfTitle(run.title)}
    </ControlPanel.Row>
  );
}

/** A Google place opened from a search: its name, "from “cafe”", × removes it. */
function OpenedRow({
  entry,
  tags,
  saved,
  onOpen,
}: {
  entry: PlaceSearchHistoryEntry;
  tags: readonly PlaceTag[];
  saved: Place | undefined;
  onOpen: (entry: PlaceSearchHistoryEntry) => void;
}): ReactNode {
  const { mutateAsync: remove } = useDeletePlaceSearch();
  return (
    <ControlPanel.Row
      icon={
        saved === undefined ? (
          <Icon icon={googleResultVisual(entry.candidate.types, tags).icon} />
        ) : (
          <PlaceGlyph visual={placeVisual(saved, tags)} />
        )
      }
      detail={`from “${entry.query}”`}
      trailing={
        saved === undefined ? (
          <Text variant="caption" tone="muted">
            {formatRelativeTime(entry.openedAt, "short")}
          </Text>
        ) : (
          <Badge variant="primary">Saved</Badge>
        )
      }
      actions={
        <ControlSizeProvider size="xs">
          <IconButton
            icon={removeIcon}
            label="Remove from recent"
            tooltip="Remove from recent"
            onClick={() => remove({ params: { id: entry.id } })}
          />
        </ControlSizeProvider>
      }
      onSelect={() => onOpen(entry)}
    >
      {entry.candidate.name}
    </ControlPanel.Row>
  );
}

/** "3 picks · 2h", "working · now", "closed · 3d". */
function RunMeta({ run }: { run: ThreadRun }): ReactNode {
  const closed = run.status === "done" || run.status === "gone";
  // A closed run says so without reading its transcript.
  const progress = useThreadProgress(closed ? null : run.id, RESULTS);
  const p = progress.status === "ready" ? progress.data : null;
  const state = closed
    ? "closed"
    : progress.status === "loading"
      ? "…"
      : progress.status === "error"
        ? "unreadable"
        : p === null
          ? "gone"
          : p.state === "working"
            ? "working"
            : p.state === "waiting"
              ? "waiting for you"
              : p.state === "failed"
                ? "stopped"
                : p.resultCount === 0
                  ? "answered"
                  : `${p.resultCount} pick${p.resultCount === 1 ? "" : "s"}`;
  return (
    <Text variant="caption" tone="muted">
      {`${state} · ${formatRelativeTime(run.createdAt, "short")}`}
    </Text>
  );
}
