import type { ReactNode } from "react";
import { buildDetailRoute } from "@plugins/build/core";
import { debugApp } from "@plugins/apps/plugins/debug/plugins/shell/core";
import { useAppLinkProps } from "@plugins/apps-core/plugins/tabs/web";
import { useFetchEndpoint } from "@plugins/infra/plugins/endpoints/web";
import { useNow } from "@plugins/primitives/plugins/relative-time/web";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { HealthStepButton } from "@plugins/shell/plugins/health-report/web";
import { useToast } from "@plugins/shell/plugins/notifications/web";
import {
  cutReleaseEndpoint,
  releaseVersion,
} from "@plugins/upstream/plugins/release/core";
import {
  githubPublication,
  releasesBody,
  type Publisher,
} from "../internal/releases-view";
import { usePublisher } from "../internal/use-publisher";

/** Re-read "6h ago" and the next tag's day once a minute while drawn. */
const NOW_TICK_MS = 60_000;

/**
 * The publisher's status, drawn by `children` — nothing elsewhere (the row
 * itself is absent there) and nothing while unread (the row's own summary
 * says "Checking…" or that the read failed, `releasesHealth`).
 */
function KnownPublisher({
  children,
}: {
  children: (status: Publisher, now: Date) => ReactNode;
}) {
  const read = usePublisher();
  const now = useNow(NOW_TICK_MS);
  switch (read.status) {
    case "loading":
    case "unavailable":
    case "error":
      return null;
    case "ready":
      break;
  }
  if (read.data.kind !== "publisher") return null;
  return children(read.data, new Date(now));
}

/** Cuts the release (`./equin version cut`, run by main's backend) and toasts the outcome. */
function useCutRelease(): () => Promise<void> {
  const fetchEndpoint = useFetchEndpoint();
  const toast = useToast();
  return async () => {
    const result = await fetchEndpoint(cutReleaseEndpoint, {});
    if (result.kind === "unavailable") {
      toast({
        type: "release-cut-unavailable",
        title: "Not released",
        description: result.message,
        variant: "error",
        category: "updates",
      });
      return;
    }
    const cut = result.value;
    toast(
      cut.kind === "released"
        ? {
            type: "release-cut",
            title: "Released",
            description: cut.detail,
            variant: "success",
            category: "updates",
          }
        : {
            type: "release-cut-failed",
            title: "Not released",
            description: cut.detail,
            variant: "error",
            category: "updates",
          },
    );
  };
}

/** The row's `actions`: the Release button, on the row's one line. */
export function ReleasesActions() {
  const release = useCutRelease();
  return (
    <KnownPublisher>
      {(status, now) => (
        <ReleaseButtonView status={status} now={now} onRelease={release} />
      )}
    </KnownPublisher>
  );
}

/** The row's `component`: what is unreleased, GitHub's side, and links. */
export function ReleasesDetail() {
  return (
    <KnownPublisher>
      {(status, now) => <ReleasesDetailView status={status} now={now} />}
    </KnownPublisher>
  );
}

/**
 * The Release button as drawn from a status — nothing while there is
 * nothing to release. `onRelease` cuts the release (the button pends on it).
 */
export function ReleaseButtonView({
  status,
  now,
  onRelease,
}: {
  status: Publisher;
  now: Date;
  onRelease: () => Promise<void>;
}) {
  const { action } = releasesBody(status, now);
  if (action === null) return null;
  return (
    <HealthStepButton
      disabled={!action.enabled}
      tooltip={action.tooltip}
      onClick={onRelease}
    >
      {action.label}
    </HealthStepButton>
  );
}

/**
 * The row's detail as drawn from a status: why the release is held back (the
 * count is the row's line), the newest release and what GitHub did with it, then
 * the build or run worth opening — nothing while there is none.
 */
export function ReleasesDetailView({
  status,
  now,
}: {
  status: Publisher;
  now: Date;
}) {
  const body = releasesBody(status, now);
  const runUrl = openableRun(status);
  const failedRunId = body.action?.failedRunId ?? null;
  return (
    <Stack gap="sm">
      {body.heldBack === null ? null : (
        <Text variant="caption" tone="muted">
          {`Held back · ${body.heldBack}`}
        </Text>
      )}
      {status.latest === null ? null : (
        <Text variant="caption" tone="muted">
          {`Latest ${releaseVersion(status.latest.tag)}`}
          {status.github === null
            ? null
            : ` · ${githubPublication(status.github).words}`}
        </Text>
      )}
      {failedRunId === null && runUrl === null ? null : (
        <Line className="gap-xs">
          {failedRunId === null ? null : <OpenBuild runId={failedRunId} />}
          {runUrl === null ? null : <OpenRun url={runUrl} />}
        </Line>
      )}
    </Stack>
  );
}

/**
 * The GitHub run worth opening: the newest release's run while GitHub is
 * still on it or after it failed — not once all is published.
 */
function openableRun(status: Publisher): string | null {
  if (status.github === null) return null;
  const gh = githubPublication(status.github);
  return gh.health === "attention" || gh.pulsing ? gh.runUrl : null;
}

/** "Open run": the release workflow's run on GitHub, in a new tab. */
function OpenRun({ url }: { url: string }) {
  return (
    <Button
      variant="ghost"
      tooltip="The release workflow's run on GitHub"
      render={<a href={url} target="_blank" rel="noopener noreferrer" />}
    >
      Open run
    </Button>
  );
}

function OpenBuild({ runId }: { runId: string }) {
  const appLinkProps = useAppLinkProps();
  return (
    <Button
      {...appLinkProps(buildDetailRoute.link(debugApp, { runId }))}
      variant="ghost"
    >
      Open build
    </Button>
  );
}
