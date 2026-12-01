import type { ReactNode } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import {
  mapResource,
  matchResource,
  useCombinedResources,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { useEndpointMutation } from "@plugins/infra/plugins/endpoints/web";
import { Badge } from "@plugins/primitives/plugins/css/plugins/badge/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import type { FieldOptionMeta } from "@plugins/fields/core";
import type { SiteFeedItemProps } from "@plugins/apps/plugins/deploy/plugins/site-feeds/plugins/editor/web";
import {
  siteFeedSyndications,
  syndicationTargetSettings,
  type SiteFeedSyndicationRow,
  type SyndicationTargetDecl,
} from "../../core";
import { retrySyndication } from "../../shared";
import { SyndicationTargets } from "../slots";
import { syndicationChip } from "../internal/chip";

/** One target in an item's Published to: its row, or null while it holds nothing yet. */
interface ItemOnTarget {
  target: SyndicationTargetDecl;
  row: SiteFeedSyndicationRow | null;
}

const NOT_POSTED: FieldOptionMeta = { label: "Not posted", variant: "muted" };

/**
 * Every target the item is on, or should be: each one holding a row for it
 * (posted, pending, failed — even one switched off since), and each one
 * switched on for its feed while the item is published (not posted yet: its
 * row is null). In the order targets are contributed; a row of a target no
 * plugin provides any more is left out (nothing here could act on it).
 */
function useItemTargets({ item, feed }: SiteFeedItemProps) {
  const targets = SyndicationTargets.Target.useContributions();
  const read = useCombinedResources({
    rows: useLive(siteFeedSyndications, { where: { itemId: item.id } }),
    settings: useLive(syndicationTargetSettings, { feedId: feed.id }),
  });
  const postable = feed.syndicate !== undefined;
  return mapResource(read, ({ rows, settings }): ItemOnTarget[] => {
    const byTarget = new Map(rows.map((r) => [r.targetId, r]));
    return targets.flatMap(({ target }) => {
      const row = byTarget.get(target.id) ?? null;
      const expected =
        postable &&
        item.state === "published" &&
        settings[target.id]?.enabled === true;
      return row !== null || expected ? [{ target, row }] : [];
    });
  });
}

/** The item's posts as chips in its row's Published to: one per target it is on, or should be. */
export function ItemSyndicationChips(props: SiteFeedItemProps): ReactNode {
  const published = props.item.state === "published";
  return matchResource(useItemTargets(props), {
    loading: () => null,
    error: () => null,
    ready: (list) =>
      list.map(({ target, row }) => {
        const chip =
          row === null ? NOT_POSTED : syndicationChip(row, published);
        return (
          <span key={target.id} title={row?.error ?? undefined}>
            <Badge variant={chip.variant}>
              {target.label}
              {row?.state === "posted" ? null : ` · ${chip.label}`}
            </Badge>
          </span>
        );
      }),
  });
}

/**
 * The opened item's posts in its Published to: per target, its state ("Not
 * posted" while a switched-on target holds none yet), its last error, Open
 * (the post's link) and Post / Retry — sent now, whichever the item asks.
 */
export function ItemSyndicationLines(props: SiteFeedItemProps): ReactNode {
  const { item } = props;
  const send = useEndpointMutation(retrySyndication);
  const published = item.state === "published";
  return matchResource(useItemTargets(props), {
    ready: (list) =>
      list.length === 0 ? null : (
        <Stack gap="xs">
          {list.map(({ target, row }) => {
            const chip =
              row === null ? NOT_POSTED : syndicationChip(row, published);
            const action =
              row === null ? "Post" : row.state === "failed" ? "Retry" : null;
            return (
              <Stack key={target.id} gap="2xs" data-target={target.id}>
                <Line gap="xs">
                  <Text variant="label">{target.label}</Text>
                  <Badge variant={chip.variant}>{chip.label}</Badge>
                  <Fill />
                  {row?.state === "posted" && row.url !== null && (
                    <Button
                      variant="ghost"
                      render={
                        <a
                          href={row.url}
                          target="_blank"
                          rel="noopener noreferrer"
                        />
                      }
                    >
                      Open
                    </Button>
                  )}
                  {action !== null && send.kind === "available" && (
                    <Button
                      variant="outline"
                      onClick={async () => {
                        await send.mutateAsync({
                          body: { itemId: item.id, targetId: target.id },
                        });
                      }}
                    >
                      {action}
                    </Button>
                  )}
                </Line>
                {row?.error != null && (
                  <Text
                    as="p"
                    variant="caption"
                    tone={row.state === "failed" ? "destructive" : "muted"}
                  >
                    {row.state === "pending"
                      ? `Retrying: ${row.error}`
                      : row.error}
                  </Text>
                )}
              </Stack>
            );
          })}
        </Stack>
      ),
  });
}
