import type { ReactNode } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import { matchResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import { useEndpointMutation } from "@plugins/infra/plugins/endpoints/web";
import { useConfig, useSetConfig } from "@plugins/config_v2/web";
import { useAudience } from "@plugins/audience/web";
import { DeveloperMark } from "@plugins/audience/plugins/developer-mark/web";
import {
  DataView,
  defineDataView,
} from "@plugins/primitives/plugins/data-view/web";
import { useOpenPane } from "@plugins/primitives/plugins/pane/web";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import {
  Inset,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Cluster } from "@plugins/primitives/plugins/css/plugins/cluster/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Placeholder } from "@plugins/primitives/plugins/css/plugins/placeholder/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { mailSortingConfig } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import {
  drawSortSample,
  mailSortCheckStatus,
  mailSortSample,
  type SortCheckStatus,
  type SortReviewRow,
} from "../../core";
import { sortingCheckMessagePane } from "../panes";
import { CheckNumbersPanel } from "./numbers-panel";

// Marker scraped by codegen (data-views.generated.ts). Must live in web/**.
const SAMPLE_VIEW = defineDataView("mail.sorting-check");

/**
 * The sorting check (design §5): what to do next — switch sorting on, draw a
 * sample, wait while it is drawn — then the sample as a list beside the
 * numbers its answers give. Developer only: it shows raw sorts.
 */
export function SortingCheck(): ReactNode {
  const audience = useAudience();
  return matchResource(audience, {
    loading: () => <Loading variant="rows" count={4} />,
    error: (e) => {
      throw e;
    },
    ready: (a) =>
      a === "developer" ? (
        <CheckBody />
      ) : (
        <Placeholder>
          The sorting check is a developer tool: switch on Developer mode in
          Settings to use it.
        </Placeholder>
      ),
  });
}

function CheckBody(): ReactNode {
  const { enabled } = useConfig(mailSortingConfig);
  const status = useLive(mailSortCheckStatus);
  return (
    <>
      <Inset x="xl" y="lg">
        <Stack gap="lg">
          <Cluster gap="xs">
            <Text variant="heading">Sorting check</Text>
            <DeveloperMark />
          </Cluster>
          {!enabled ? (
            <SortingOff />
          ) : (
            matchResource(status, {
              loading: () => <Loading variant="rows" count={3} />,
              error: (e) => {
                throw e;
              },
              ready: (s) => <WithStatus status={s} />,
            })
          )}
        </Stack>
      </Inset>
    </>
  );
}

function SortingOff(): ReactNode {
  const set = useSetConfig(mailSortingConfig);
  return (
    <Stack gap="sm">
      <Text tone="faint">
        Sorting is off. The check needs it on: Mail then sorts the mail it reads
        (new mail too), but shows nothing different until the Inbox's bundles
        are built.
      </Text>
      <Cluster gap="sm">
        <Button onClick={() => set("enabled", true)}>Turn sorting on</Button>
      </Cluster>
    </Stack>
  );
}

function DrawButton({
  replace,
  label,
}: {
  replace: boolean;
  label?: string;
}): ReactNode {
  const draw = useEndpointMutation(drawSortSample);
  if (draw.kind === "unavailable")
    return <Text tone="faint">{draw.message}</Text>;
  return (
    <Button
      variant={replace ? "outline" : "default"}
      onClick={() => draw.mutateAsync({ body: { replace } })}
    >
      {label ??
        (replace ? "Draw a new sample (drops these answers)" : "Draw a sample")}
    </Button>
  );
}

const plural = (n: number, one: string, many = `${one}s`) =>
  `${n} ${n === 1 ? one : many}`;

function WithStatus({ status }: { status: SortCheckStatus }): ReactNode {
  if (status.kind === "none")
    return (
      <Stack gap="sm">
        <Text tone="faint">
          A sample is the Inbox's newest 200 conversations, read and sorted,
          then about 150 of their messages picked: every one needing you, every
          one with a fact, and up to 15 more per bundle. Drawing it reads those
          conversations from Gmail at Mail's background pace (about 20–30
          minutes) and asks the model about the ones the rules cannot sort.
        </Text>
        <Cluster gap="sm">
          <DrawButton replace={false} />
        </Cluster>
      </Stack>
    );
  if (status.kind === "drawing")
    return (
      <Stack gap="sm">
        <Text>
          {status.error !== null
            ? `Drawing stopped: ${status.error}`
            : status.pool === null
              ? "Listing the Inbox…"
              : `Reading the Inbox: ${status.read} of ${plural(status.pool, "conversation")} read, ${status.sorted} of ${plural(status.messages, "message")} sorted${status.failed > 0 ? `, ${status.failed} could not be` : ""}. The sample is picked once every one is sorted.`}
        </Text>
        <Cluster gap="sm">
          <DrawButton replace label="Start over" />
        </Cluster>
      </Stack>
    );
  return <Sample failed={status.failed} />;
}

function Sample({ failed }: { failed: number }): ReactNode {
  const sample = useLive(mailSortSample);
  return matchResource(sample, {
    loading: () => <Loading variant="rows" count={6} />,
    error: (e) => {
      throw e;
    },
    ready: (rows) => <SampleRows rows={rows} failed={failed} />,
  });
}

function SampleRows({
  rows,
  failed,
}: {
  rows: SortReviewRow[];
  failed: number;
}): ReactNode {
  const openPane = useOpenPane();
  const selected = sortingCheckMessagePane.useRouteEntry()?.params.messageId;
  const checked = rows.filter((r) => r.reviewedAt !== null);
  const next = rows.find((r) => r.reviewedAt === null);
  return (
    <Stack gap="lg">
      <Stack gap="sm">
        <Text>
          {checked.length} of {plural(rows.length, "message")} checked.
          {checked.length < rows.length
            ? " Open each one, read it, and confirm or correct its sort."
            : " Every message is checked."}
          {failed > 0
            ? ` ${plural(failed, "message")} of the pool could not be sorted and is left out.`
            : ""}
        </Text>
        <Cluster gap="sm">
          {next !== undefined && (
            <Button
              {...openPane.link(
                sortingCheckMessagePane,
                { messageId: next.id },
                { mode: "push" },
              )}
            >
              {checked.length === 0 ? "Start checking" : "Next unchecked"}
            </Button>
          )}
          <DrawButton replace />
        </Cluster>
      </Stack>
      <CheckNumbersPanel rows={checked} />
      <DataView<SortReviewRow>
        rows={rows}
        collection={mailSortSample}
        rowKey={(r) => r.id}
        views={["list", "table"]}
        defaultView="table"
        storageKey={SAMPLE_VIEW}
        selectedRowId={selected}
        rowActivation={(r) =>
          openPane.to(
            sortingCheckMessagePane,
            { messageId: r.id },
            { mode: "push" },
          )
        }
        emptyState="The pool gave no sorted message to check."
      />
    </Stack>
  );
}
