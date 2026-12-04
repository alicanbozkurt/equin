import { useState, type DragEvent, type ReactNode } from "react";
import { Cluster } from "@plugins/primitives/plugins/css/plugins/cluster/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Button, cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import type { PlaceTag } from "@plugins/apps/plugins/places/plugins/places-core/core";
import {
  mergeRows,
  moveTag,
  removeTag,
  splitRow,
  type SidebarState,
} from "../../core";
import { TagChip } from "./tag-chip";
import {
  FilterBox,
  FilterChipGroup,
  FilterDropPill,
} from "../parts/filter-box";

/** Where a dragged chip can land: an include row, or "and …" (a row of its own). */
type DropZone = number | "new";

export interface TagFilterBoxProps {
  state: SidebarState;
  /** The whole tag tree (chip names, marks, path tooltips). */
  tags: readonly PlaceTag[];
  onChange: (next: SidebarState) => void;
  /** A footer line under the rows (the preset's filter actions: Clear, Save …). */
  footer?: ReactNode;
}

/**
 * The sidebar's tag filter as an AND of OR-rows ("Tagged"), then the excluded
 * tags ("Not tagged"). Between two chips of a row sits an `or`: a click splits
 * the row there (both required). Between two rows sits an `and`: a click
 * merges them (either one). An included chip drags onto another row, or onto
 * the "and …" zone shown while dragging for a row of its own (HTML5 drag: the
 * chips move between containers, which the single-container sortable list
 * does not do). × removes a tag.
 */
export function TagFilterBox({
  state,
  tags,
  onChange,
  footer,
}: TagFilterBoxProps): ReactNode {
  const byId = new Map<string, PlaceTag>(tags.map((t) => [t.id, t]));
  const known = (ids: readonly string[]) =>
    ids.map((id) => byId.get(id)).filter((t): t is PlaceTag => !!t);

  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<DropZone | null>(null);
  const endDrag = () => {
    setDragging(null);
    setOver(null);
  };
  // A drop zone's handlers: it lights up under a dragged chip and moves it in.
  const dropZone = (zone: DropZone) => ({
    onDragOver: (e: DragEvent<HTMLElement>) => {
      if (dragging === null) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      if (over !== zone) setOver(zone);
    },
    onDragLeave: (e: DragEvent<HTMLElement>) => {
      const to = e.relatedTarget;
      if (to instanceof Node && e.currentTarget.contains(to)) return;
      if (over === zone) setOver(null);
    },
    onDrop: (e: DragEvent<HTMLElement>) => {
      if (dragging === null) return;
      e.preventDefault();
      onChange(moveTag(state, dragging, zone));
      endDrag();
    },
  });

  const excluded = known(state.exclude);
  return (
    <FilterBox footer={footer}>
      {state.rows.map((row, ri) => {
        const chips = known(row);
        return (
          <Cluster key={row.join(" ")} gap="xs">
            {ri === 0 ? (
              <Text variant="caption" tone="muted">
                Tagged
              </Text>
            ) : (
              <Button
                variant="ghost"
                aspect="inline"
                tooltip="either (or)"
                onClick={() => onChange(mergeRows(state, ri - 1))}
              >
                <Text variant="eyebrow" tone="muted">
                  and
                </Text>
              </Button>
            )}
            <FilterChipGroup
              grouped={chips.length > 1}
              over={over === ri}
              zone={dropZone(ri)}
            >
              {chips.map((tag, i) => (
                <Cluster key={tag.id} gap="2xs">
                  {i > 0 ? (
                    <Button
                      variant="ghost"
                      aspect="inline"
                      tooltip="require both (and)"
                      onClick={() => onChange(splitRow(state, ri, i))}
                    >
                      <Text variant="caption" tone="primary" className="italic">
                        or
                      </Text>
                    </Button>
                  ) : null}
                  <span
                    draggable
                    onDragStart={(e) => {
                      e.dataTransfer.effectAllowed = "move";
                      e.dataTransfer.setData("text/plain", tag.name);
                      setDragging(tag.id);
                    }}
                    onDragEnd={endDrag}
                    className={cn(
                      "cursor-grab",
                      dragging === tag.id && "opacity-50",
                    )}
                  >
                    <TagChip
                      tag={tag}
                      tags={tags}
                      onRemove={() => onChange(removeTag(state, tag.id))}
                    />
                  </span>
                </Cluster>
              ))}
            </FilterChipGroup>
          </Cluster>
        );
      })}
      {dragging !== null ? (
        <Cluster gap="xs">
          <FilterDropPill over={over === "new"} zone={dropZone("new")}>
            <Text variant="caption" tone={over === "new" ? "primary" : "muted"}>
              and …
            </Text>
          </FilterDropPill>
        </Cluster>
      ) : null}
      {excluded.length > 0 ? (
        <Cluster gap="xs">
          <Text variant="caption" tone="muted">
            Not tagged
          </Text>
          {excluded.map((tag) => (
            <TagChip
              key={tag.id}
              tag={tag}
              tags={tags}
              excluded
              onRemove={() => onChange(removeTag(state, tag.id))}
            />
          ))}
        </Cluster>
      ) : null}
    </FilterBox>
  );
}
