import { useMemo, type ReactNode } from "react";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { ResourceErrorInline } from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  DataView,
  defineDataView,
  fieldOverrides,
  liveDataSource,
} from "@plugins/primitives/plugins/data-view/web";
import {
  useDeploymentShips,
  type HostQuerySubject,
} from "@plugins/apps/plugins/deploy/plugins/host-query/web";
import { MirrorFreshness } from "@plugins/apps/plugins/deploy/plugins/site-mirror/plugins/pull/web";
import { SITE_SUBSCRIBERS_MIRROR_SET_ID } from "@plugins/apps/plugins/deploy/plugins/site-subscribers/plugins/intake/core";
import {
  SiteCard,
  SiteCardBody,
} from "@plugins/apps/plugins/deploy/plugins/deployments/web";
import { siteSubscribersList, type SiteSubscriberRow } from "../../core";
import { INTAKE_PLUGIN_ID } from "../internal/intake-plugin-id";
import { useSubscribersCopy } from "../internal/use-subscribers-copy";
import { EmailLink } from "./email-link";

// Marker scraped by codegen (data-views.generated.ts). Must live in web/**.
const SUBSCRIBERS_VIEW = defineDataView("deploy.site-subscribers");

/** What the freshness line's failure sentences call this set. */
export const SUBSCRIBERS_SUBJECT: HostQuerySubject = {
  reading: "subscribers",
  answer: "a page of subscribers",
};

/**
 * The live source: every address of the site's copy, searched by address and
 * filtered in SQL. Scoped per site below.
 */
const subscribersSource = liveDataSource(siteSubscribersList, {
  surface: SUBSCRIBERS_VIEW,
  unscoped: {
    reason:
      "served from this computer's copy of the site's table (a per-replica schema outside the change feed) — a custom column is a Postgres side table joined into a routed window, which an external window cannot join",
  },
  searchable: ["email"],
});

// What the list says of the fields it derives from `siteSubscribersList`: the
// address as a mail link, and widths. `deploymentId` is the scope every read
// states — not a column.
const overrides = fieldOverrides(siteSubscribersList, {
  email: { cell: (s) => <EmailLink email={s.email} />, width: "18rem" },
  source: { width: "8rem" },
  createdAt: { width: "7rem" },
  status: { width: "8rem" },
  spamReason: { width: "10rem" },
  deploymentId: { visible: false, filterable: false, groupable: false },
});

/**
 * **Subscribers** — the addresses visitors signed up for product updates
 * with, every one of them, from this computer's copy of the site's
 * subscribers (synced from the box on open, hourly and on Sync now). Shown
 * only when the deployment's composition ships the intake.
 */
export function SubscribersSection({
  deploymentId,
}: {
  deploymentId: string;
}): ReactNode {
  const ships = useDeploymentShips(deploymentId, INTAKE_PLUGIN_ID);
  switch (ships.kind) {
    case "pending":
      return <Loading variant="rows" count={3} />;
    case "failed":
      return (
        <ResourceErrorInline
          variant="block"
          subject="whether this deployment takes signups"
          error={ships.error}
          refetch={ships.refetch}
        />
      );
    case "yes":
      return <Subscribers deploymentId={deploymentId} />;
    // The gate removes the tab on `no`; a frame between the two renders
    // nothing rather than a spinner for a tab that is going away.
    case "no":
      return null;
  }
}

function Subscribers({ deploymentId }: { deploymentId: string }): ReactNode {
  const copy = useSubscribersCopy(deploymentId);
  return (
    <SiteCard title="Subscribers">
      <SiteCardBody>
        <Stack gap="md">
          <MirrorFreshness
            deploymentId={deploymentId}
            setId={SITE_SUBSCRIBERS_MIRROR_SET_ID}
            subject={SUBSCRIBERS_SUBJECT}
          />
          {copy.kind === "loading" ? (
            <Loading variant="rows" count={4} />
          ) : copy.kind === "error" ? (
            <ResourceErrorInline
              variant="block"
              subject="this site's copy of its subscribers"
              error={copy.error}
              refetch={copy.refetch}
            />
          ) : copy.kind === "copied" ? (
            <SubscriberList deploymentId={deploymentId} />
          ) : copy.syncing ? (
            <Loading variant="rows" count={4} />
          ) : null}
        </Stack>
      </SiteCardBody>
    </SiteCard>
  );
}

function SubscriberList({ deploymentId }: { deploymentId: string }): ReactNode {
  // This site's subscribers: its scope, stated as data (never a filter the
  // user's Filter control could name or widen).
  const source = useMemo(
    () => subscribersSource.scoped({ where: { deploymentId } }),
    [deploymentId],
  );
  return (
    <DataView<SiteSubscriberRow>
      source={source}
      overrides={overrides}
      views={["list", "table"]}
      defaultView="table"
      emptyState={<>No one has subscribed yet.</>}
    />
  );
}
