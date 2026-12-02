import type {
  Contribution,
  Slot,
} from "@plugins/framework/plugins/web-sdk/core";
import type { SlotHandle } from "@plugins/framework/plugins/slot-declaration/core";
import type { Hook } from "@plugins/framework/plugins/hook-value/core";
import type { ResourceResult } from "@plugins/network/plugins/live/plugins/live-state/web";
import type { ComponentType, ReactNode } from "react";

/**
 * `depth` is the middleware's place in the wrapping chain, not a position among
 * siblings: the lowest depth wraps outermost, every higher one nests inside it.
 */
export interface SlotItemMiddleware {
  /** Wrapping depth: lower wraps outside higher (the error boundary is deepest). */
  depth: number;
  Component: ComponentType<{
    slotId: string;
    contribution: Contribution;
    children: ReactNode;
  }>;
}

export interface SlotListMiddleware {
  /** Wrapping depth around the whole list: lower wraps outside higher. */
  depth: number;
  Component: ComponentType<{
    slotId: string;
    /** The slot's own description (kind, `partOfComponent`, …). */
    slotMeta: SlotHandle["meta"];
    contributions: readonly Contribution[];
    renderItem: (contribution: Contribution) => ReactNode;
    children: ReactNode;
  }>;
}

/**
 * How a reorderable slot's layout is read by a host that draws it itself
 * (`useSlotLayout`, `useSlotOrder`): the data-level twin of the list
 * middleware — the same layout, nothing rendered until the host asks.
 * Contributed by the plugin that owns layouts (reorder's slot-middleware, a
 * companion), so a host names no layout engine.
 *
 * The hook returns the slot's layout as a TREE (hidden contributions left out):
 * its items and the nodes the layout places between them, a container's
 * members inside it. A read: `loading` while the slot's layout is not known
 * yet, never the raw registration order standing in for it (that would show
 * hidden items and then jump). The error arm carries the last-known layout as
 * `stale` when there was one, and never the raw order when there was not.
 */
export interface SlotOrder {
  useOrder: Hook<
    (
      slot: SlotHandle,
      contributions: readonly Contribution[],
    ) => ResourceResult<readonly SlotLayoutEntry<Contribution>[]>
  >;
}

/**
 * One entry of a slot's layout, read as a tree: a contribution, or a node the
 * layout places among them.
 *
 * A node is opaque to slot-render — no node type is named here. A host draws
 * one through its `render` (exactly what `.Render` draws for it, its members
 * passed as `children`), or acts on its generic roles: `container` (it holds
 * `members`) and `overflow` (its members are put out of the way, shown on
 * demand — the health report's rows behind its chevron).
 */
export type SlotLayoutEntry<C> = SlotLayoutItem<C> | SlotLayoutNode<C>;

/** A contribution, at its place in the layout. */
export interface SlotLayoutItem<C> {
  kind: "item";
  contribution: C;
}

/** A node of the layout (a spacer, a divider, a header or overflow group). */
export interface SlotLayoutNode<C> {
  kind: "node";
  /** The node's id in the layout: a stable React key. */
  key: string;
  /** It holds members (a header, an overflow group); a leaf otherwise. */
  container: boolean;
  /** Its members are the slot's overflow: put out of the way, shown on demand. */
  overflow: boolean;
  /** Its members, in order — `[]` for a leaf. */
  members: readonly SlotLayoutEntry<C>[];
  /**
   * Draws the node itself, at rest — its node type's render, with its writes
   * (a header's collapse toggle) bound to the slot's layout. A container is
   * handed its members, drawn by the host, as `children`.
   */
  render: (args: {
    children?: ReactNode;
    orientation: "horizontal" | "vertical";
  }) => ReactNode;
}

/** What the box being stamped is, for a {@link SlotItemAttrsFn}. */
export interface SlotItemBox {
  slotId: string;
  contribution: Contribution;
  /**
   * True when the box generates no box of its own (`display:contents`) — it is
   * in the DOM but there is nothing to point at and no layout it owns. A
   * describing consumer usually wants to say so, since walks that look for the
   * nearest *authored* element must skip it.
   */
  boxless: boolean;
}

/**
 * DOM attributes to stamp onto one contribution's box. Return `null` for
 * nothing.
 *
 * MUST be pure and cheap: it runs during render, once per contribution.
 */
export type SlotItemAttrsFn = (
  box: SlotItemBox,
) => Record<string, string | undefined> | null;

declare const slotLayoutBrand: unique symbol;

/**
 * What a slot's layout may hold: `"items"` — its contributions only — or
 * `"nodes"` — spacers, dividers and groups between them too.
 */
export type SlotLayoutKind = "items" | "nodes";

/**
 * The type-only mark of what a slot's layout may hold. A render slot carries
 * it (`"nodes"` unless declared `layout: "items"`); a slot with no layout of
 * nodes (`defineSlot`, a mount slot, an ordered data slot) carries none, and is
 * items-only by nature. Never set at runtime: `meta.layoutNodes` is the fact.
 */
export interface SlotLayoutMark<L extends SlotLayoutKind> {
  readonly [slotLayoutBrand]?: L;
}

/**
 * A slot whose layout holds items only: what `useSlotOrder` accepts. A render
 * slot whose layout may place nodes is not one — its host reads the tree
 * (`useSlotLayout`), or it would drop the nodes.
 */
export type ItemsOnlySlot<P> = Slot<P> & SlotLayoutMark<"items">;
