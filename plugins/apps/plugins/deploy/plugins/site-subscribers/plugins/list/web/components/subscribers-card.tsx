import type { ReactNode } from "react";
import { useDeploymentShips } from "@plugins/apps/plugins/deploy/plugins/host-query/web";
import { MirrorFreshness } from "@plugins/apps/plugins/deploy/plugins/site-mirror/plugins/pull/web";
import { SITE_SUBSCRIBERS_MIRROR_SET_ID } from "@plugins/apps/plugins/deploy/plugins/site-subscribers/plugins/intake/core";
import {
  SITE_CARD_LIST_TOOLBAR,
  SiteCard,
  SiteCardBody,
  useSiteTabLink,
  type SiteProps,
} from "@plugins/apps/plugins/deploy/plugins/deployments/web";
import type { LiveWhereOf } from "@plugins/network/plugins/live/core";
import { useLive } from "@plugins/network/plugins/live/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import {
  DataView,
  defineDataView,
} from "@plugins/primitives/plugins/data-view/web";
import { linkProps } from "@plugins/primitives/plugins/link-gesture/web";
import { ResourceErrorInline } from "@plugins/network/plugins/live/plugins/live-state/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { RelativeTime } from "@plugins/primitives/plugins/relative-time/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { siteSubscribersList, type SiteSubscriberRow } from "../../core";
import { INTAKE_PLUGIN_ID } from "../internal/intake-plugin-id";
import { useSubscribersCopy } from "../internal/use-subscribers-copy";
import { SUBSCRIBERS_SUBJECT } from "./subscribers-section";

// Marker scraped by codegen (data-views.generated.ts). Must live in web/**.
const SUBSCRIBERS_CARD_VIEW = defineDataView(
  "deploy.site-subscribers.overview",
);

const chevronIcon = symbol("chevron-right");

/** How many addresses the Overview shows. */
const NEWEST = 3;

function AllLink(): ReactNode {
  const link = useSiteTabLink("subscribers");
  return (
    <Button variant="ghost" {...linkProps(link)}>
      All
      <Icon icon={chevronIcon} />
    </Button>
  );
}

/**
 * **Subscribers** (Overview) — how many addresses are subscribed and the
 * newest three, from this computer's copy of the site's subscribers (the
 * Subscribers tab's). Absent when the composition ships no intake, like the
 * tab.
 */
export function SubscribersCard({ deployment }: SiteProps): ReactNode {
  const ships = useDeploymentShips(deployment.id, INTAKE_PLUGIN_ID);
  switch (ships.kind) {
    case "no":
      return null;
    case "pending":
      return (
        <SiteCard title="Subscribers">
          <SiteCardBody>
            <Loading variant="rows" count={3} />
          </SiteCardBody>
        </SiteCard>
      );
    case "failed":
      return (
        <SiteCard title="Subscribers">
          <SiteCardBody>
            <ResourceErrorInline
              variant="block"
              subject="whether this site takes signups"
              error={ships.error}
              refetch={ships.refetch}
            />
          </SiteCardBody>
        </SiteCard>
      );
    case "yes":
      return <NewestSubscribers deploymentId={deployment.id} />;
  }
}

function NewestSubscribers({
  deploymentId,
}: {
  deploymentId: string;
}): ReactNode {
  const copy = useSubscribersCopy(deploymentId);
  return (
    <SiteCard title="Subscribers" trailing={<AllLink />}>
      <SiteCardBody>
        {copy.kind === "loading" ? (
          <Loading variant="rows" count={3} />
        ) : copy.kind === "error" ? (
          <ResourceErrorInline
            variant="block"
            subject="this site's copy of its subscribers"
            error={copy.error}
            refetch={copy.refetch}
          />
        ) : copy.kind === "copied" ? (
          <CountAndNewest deploymentId={deploymentId} />
        ) : (
          // Not copied yet: the freshness line says why (copying, a failed
          // pull) and asks for the first sync.
          <MirrorFreshness
            deploymentId={deploymentId}
            setId={SITE_SUBSCRIBERS_MIRROR_SET_ID}
            subject={SUBSCRIBERS_SUBJECT}
          />
        )}
      </SiteCardBody>
    </SiteCard>
  );
}

function CountAndNewest({ deploymentId }: { deploymentId: string }): ReactNode {
  const where: LiveWhereOf<typeof siteSubscribersList> = {
    deploymentId,
    status: "subscribed",
  };
  const total = useLive(siteSubscribersList, { count: true, where });
  const newest = useLive(siteSubscribersList, {
    where,
    orderBy: [["createdAt", "desc"]],
    limit: NEWEST,
  });
  const link = useSiteTabLink("subscribers");
  if (total.status === "loading" || newest.status === "loading") {
    return <Loading variant="rows" count={3} />;
  }
  if (total.status === "error") {
    return (
      <ResourceErrorInline
        variant="block"
        subject="how many subscribe to this site"
        error={total.error}
        refetch={total.refetch}
      />
    );
  }
  if (newest.status === "error") {
    return (
      <ResourceErrorInline
        variant="block"
        subject="this site's subscribers"
        error={newest.error}
        refetch={newest.refetch}
      />
    );
  }
  return (
    <Stack gap="sm">
      <Text variant="label">
        {total.data} {total.data === 1 ? "subscriber" : "subscribers"}
      </Text>
      <DataView<SiteSubscriberRow>
        rows={newest.data}
        collection={siteSubscribersList}
        rowKey={(s) => s.id}
        views={["list"]}
        defaultView="list"
        density="compact"
        toolbar={SITE_CARD_LIST_TOOLBAR}
        storageKey={SUBSCRIBERS_CARD_VIEW}
        rowActivation={() => link}
        viewOptions={{
          list: {
            renderRow: (s: SiteSubscriberRow) => (
              <SubscriberLine subscriber={s} />
            ),
          },
        }}
        emptyState={<>No one has subscribed yet.</>}
      />
    </Stack>
  );
}

function SubscriberLine({
  subscriber,
}: {
  subscriber: SiteSubscriberRow;
}): ReactNode {
  return (
    <Fill>
      <Line>
        <Fill>
          <Text variant="label">{subscriber.email}</Text>
        </Fill>
        <Text as="span" variant="caption" tone="faint">
          <RelativeTime date={subscriber.createdAt} />
        </Text>
      </Line>
    </Fill>
  );
}
