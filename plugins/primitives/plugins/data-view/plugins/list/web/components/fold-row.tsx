import type { ReactNode } from "react";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Row } from "@plugins/primitives/plugins/css/plugins/row/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import {
  Inset,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { FoldMotion } from "@plugins/primitives/plugins/collapsible/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import {
  DataViewIdentityGlyph,
  type DataViewFoldByConfig,
  type DataViewFoldGroup,
  type DataViewRowEntry,
} from "@plugins/primitives/plugins/data-view/web";
import {
  dataPart,
  formatSectionCount,
  heldRowKeysProps,
} from "@plugins/primitives/plugins/data-view/core";

const chevronIcon = symbol("chevron-right");
// The value as a view of its own: the view, filtered to it.
const openViewIcon = symbol("filter-list");

/**
 * A fold row (`fold.by`): one value of the fold's field standing for its
 * loaded rows — an ordinary list row, told apart by its value's glyph in the
 * glyph place, its quieter label and its count (`n+` while the read can
 * grow), then the surface's summary (`foldBy.renderSummary`), the newest
 * member's trailing fields (`trailing`, drawn by the list so they sit in the
 * aligned slots — or the surface's `foldBy.renderTrailing`) and a chevron. A press opens it in place onto its members,
 * indented beneath it like attached rows; open while the read can grow, it
 * ends in "Open <value> as a view" when the surface says where that goes.
 * The surface's `foldBy.renderActions` are its hover cluster.
 */
export function FoldRow({
  entry,
  group,
  open,
  onToggle,
  foldBy,
  trailing,
  size,
  renderMember,
}: {
  entry: DataViewRowEntry<unknown>;
  group: DataViewFoldGroup<unknown>;
  open: boolean;
  onToggle: () => void;
  foldBy: DataViewFoldByConfig<unknown> | undefined;
  trailing: ReactNode;
  size: "sm" | "md";
  renderMember: (member: DataViewRowEntry<unknown>) => ReactNode;
}): ReactNode {
  const summary = foldBy?.renderSummary?.(group);
  const openAsView = foldBy?.openAsView;
  const actions = foldBy?.renderActions?.(group) ?? null;
  const members = entry.children ?? [];
  return (
    <Stack gap="none" {...dataPart("dv.fold-row-group")}>
      <Row
        data-fold-row={group.valueKey}
        // Closed, the fold row is where its first member is drawn: it carries
        // that row's key, so a paged read measuring the rows on screen
        // (`[data-row-key]`) holds the member's page while the fold row shows.
        // Open, the member draws itself (one element per key).
        data-row-key={open ? undefined : (members[0]?.key ?? undefined)}
        // …and every other member's, so the pages of the rows it counts stay
        // held while it shows — not only its newest member's.
        {...(open ? {} : heldRowKeysProps(memberKeys(members).slice(1)))}
        {...dataPart("dv.fold-row")}
        size={size}
        onClick={onToggle}
        aria-expanded={open}
        icon={<DataViewIdentityGlyph identity={group.identity} />}
        {...(actions === null ? {} : { actions })}
      >
        <Text
          variant="label"
          className="font-medium text-muted-foreground"
          data-list-body=""
        >
          {group.label}
        </Text>
        <Text
          variant="caption"
          className={cn("tabular-nums text-faint-foreground", rigidClass())}
          aria-label={`${formatSectionCount(group.count)} rows`}
        >
          {formatSectionCount(group.count)}
        </Text>
        {summary != null ? (
          <Text variant="caption" className="text-faint-foreground">
            {summary}
          </Text>
        ) : null}
        <Fill />
        {foldBy?.renderTrailing !== undefined
          ? foldBy.renderTrailing(group)
          : trailing}
        <Icon
          icon={chevronIcon}
          aria-hidden
          className={cn(
            "text-faint-foreground transition-transform",
            open && "rotate-90",
            rigidClass(),
          )}
        />
      </Row>
      <FoldMotion open={open}>
        <Inset l="lg">
          <Stack gap="none">
            {members.map(renderMember)}
            {openAsView && group.count.kind === "atLeast" ? (
              <Row
                size={size}
                onClick={() => openAsView(group)}
                icon={<Icon icon={openViewIcon} aria-hidden />}
                {...dataPart("dv.fold-row-open")}
              >
                <Text variant="caption" className="text-muted-foreground">
                  {`Open ${group.label} as a view`}
                </Text>
              </Row>
            ) : null}
          </Stack>
        </Inset>
      </FoldMotion>
    </Stack>
  );
}

/** Every member entry's key, in order, attached rows after their parent. */
function memberKeys(entries: readonly DataViewRowEntry<unknown>[]): string[] {
  return entries.flatMap((e) => [e.key, ...memberKeys(e.children ?? [])]);
}
