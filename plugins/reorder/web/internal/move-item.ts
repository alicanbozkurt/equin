import type {
  ReorderNode,
  ReorderTree,
} from "@plugins/fields/plugins/reorder-tree/core";
import { normalizeNode } from "@plugins/fields/plugins/reorder-tree/plugins/config/core";
import { contributionKey, isNodeData, type ReorderState } from "./sorting";

/** The `entryKey` an item node names, or null for a typed node. */
function itemKeyOf(node: ReorderNode): string | null {
  const n = normalizeNode(node);
  return n.kind === "item" ? n.item : null;
}

function namedKeys(tree: ReorderTree, into: Set<string>): Set<string> {
  for (const node of tree) {
    const n = normalizeNode(node);
    if (n.kind === "item") into.add(n.item);
    else if (n.members) namedKeys(n.members, into);
  }
  return into;
}

/**
 * The tree with every live top-level item it does not name appended, in the
 * order `applyTree` draws them (its natural-order tail) — so an item the
 * layout never placed has a node to move, and moving it leaves the rest where
 * they were drawn.
 */
function materialize(tree: ReorderTree, state: ReorderState): ReorderTree {
  const named = namedKeys(tree, new Set());
  const tail: string[] = [];
  for (const entry of state.entries) {
    if (isNodeData(entry)) continue;
    const key = contributionKey(entry);
    if (key && !named.has(key)) tail.push(key);
  }
  return tail.length ? [...tree, ...tail] : tree;
}

/** `tree` without `key`'s item node (top level or inside a container), and that node. */
function take(
  tree: ReorderTree,
  key: string,
): { tree: ReorderTree; node: ReorderNode | null } {
  let taken: ReorderNode | null = null;
  const out: ReorderNode[] = [];
  for (const node of tree) {
    if (taken === null && itemKeyOf(node) === key) {
      taken = node;
      continue;
    }
    if (
      taken === null &&
      typeof node === "object" &&
      "type" in node &&
      Array.isArray(node.items)
    ) {
      const inner = take(node.items, key);
      if (inner.node !== null) {
        taken = inner.node;
        out.push({ ...node, items: [...inner.tree] });
        continue;
      }
    }
    out.push(node);
  }
  return { tree: out, node: taken };
}

/** `tree` with `moved` placed `zone` of `target`'s item node, at its level; null when absent. */
function insertBeside(
  tree: ReorderTree,
  target: string,
  zone: "before" | "after",
  moved: ReorderNode,
): ReorderTree | null {
  const out: ReorderNode[] = [];
  let placed = false;
  for (const node of tree) {
    if (!placed && itemKeyOf(node) === target) {
      if (zone === "before") out.push(moved, node);
      else out.push(node, moved);
      placed = true;
      continue;
    }
    if (
      !placed &&
      typeof node === "object" &&
      "type" in node &&
      Array.isArray(node.items)
    ) {
      const inner = insertBeside(node.items, target, zone, moved);
      if (inner !== null) {
        out.push({ ...node, items: [...inner] });
        placed = true;
        continue;
      }
    }
    out.push(node);
  }
  return placed ? out : null;
}

/**
 * The slot's `items` tree with the item `key` moved `zone` of the item
 * `target` — the one-item move a consumer's drag makes. Items the tree does
 * not name yet are first appended in their drawn order; the moved node keeps
 * its form (a bare key, or `{ item, … }`), and lands at the target's level
 * (inside its container when the target sits in one). Spacers, dividers,
 * hidden items and containers stay as they are.
 *
 * Throws when either item is in neither the tree nor the live state: a drag
 * only names drawn rows, so a miss is a broken assumption, never a no-op.
 */
export function moveItemInTree(
  tree: ReorderTree,
  state: ReorderState,
  key: string,
  target: string,
  zone: "before" | "after",
): ReorderTree {
  if (key === target) return tree;
  const full = materialize(tree, state);
  const { tree: without, node } = take(full, key);
  if (node === null) {
    throw new Error(`reorder: moveItem: "${key}" is not an item of this slot`);
  }
  const next = insertBeside(without, target, zone, node);
  if (next === null) {
    throw new Error(
      `reorder: moveItem: target "${target}" is not an item of this slot`,
    );
  }
  return next;
}
