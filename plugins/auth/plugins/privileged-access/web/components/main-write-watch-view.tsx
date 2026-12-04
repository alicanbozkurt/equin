import type { ReactElement } from "react";
import {
  DataView,
  defineDataView,
  fieldOverrides,
  liveDataSource,
} from "@plugins/primitives/plugins/data-view/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { RelativeTime } from "@plugins/primitives/plugins/relative-time/web";
import { mainWriteWatch, type MainWriteWatchRow } from "../../core";

// Marker scraped by codegen (data-views.generated.ts). Must live in web/**.
const MAIN_WRITE_WATCH = defineDataView("settings.privileged-access.watch");

// The live window over main_write_watch, newest last seen first: a new watched
// write reaches an open list through the change feed.
const watchSource = liveDataSource(mainWriteWatch, {
  surface: MAIN_WRITE_WATCH,
  searchable: ["route", "userAgent", "lastPath"],
});

const mono = (value: string | null): ReactElement => (
  <Text
    as="span"
    variant="caption"
    className="truncate font-mono"
    title={value ?? undefined}
  >
    {value ?? "—"}
  </Text>
);

const overrides = fieldOverrides(mainWriteWatch, {
  method: { width: "5rem" },
  route: { cell: (r) => mono(r.route), width: "minmax(0,1fr)" },
  caller: { width: "6rem" },
  userAgent: { cell: (r) => mono(r.userAgent), width: "minmax(0,14rem)" },
  count: { width: "4rem" },
  lastSeenAt: {
    cell: (r) => <RelativeTime date={r.lastSeenAt} />,
    width: "7rem",
  },
  lastPath: { cell: (r) => mono(r.lastPath), width: "minmax(0,1fr)" },
});

/**
 * Main write gate, watch mode: every owner-only write that reached main with
 * no browser behind it, on a route declaring no agent channel.
 */
export function MainWriteWatchView(): ReactElement {
  return (
    <Stack gap="md">
      <Stack gap="xs" className="px-md">
        <Text as="h2" variant="heading">
          Main write gate (watch mode)
        </Text>
        <Text as="p" variant="caption" tone="muted">
          Main does not refuse these writes yet. Once the gate enforces, each of
          them would be refused: they reached main without a browser behind
          them. A legitimate one needs its route declared as an agent channel (
          <code>agentWrite</code>).
        </Text>
      </Stack>
      <DataView<MainWriteWatchRow>
        overrides={overrides}
        source={watchSource}
        views={["table", "list"]}
        defaultView="table"
        emptyState="No write main would refuse has been seen"
      />
    </Stack>
  );
}
