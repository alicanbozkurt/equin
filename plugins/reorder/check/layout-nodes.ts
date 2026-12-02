import type {
  Check,
  CheckResult,
} from "@plugins/framework/plugins/tooling/core";
import type { WebListDeclaration } from "@plugins/framework/plugins/list-catalog/core";
import {
  asPath,
  type PluginId,
} from "@plugins/framework/plugins/plugin-id/core";
import { parseConfigText } from "@plugins/config_v2/core";
import type { ReorderTree } from "@plugins/fields/plugins/reorder-tree/core";
import { normalizeNode } from "@plugins/fields/plugins/reorder-tree/plugins/config/core";

// No flaw: a layout is user-authored data the type system cannot see. A slot
// declared `layout: "items"` is read flat (`useSlotOrder`), which throws on a
// node at runtime, and the layout editor offers it no insert — but a committed
// layout is hand-written JSONC, so only a read of the file can refuse a node
// there before a page throws on it. Likewise a node type no plugin registers
// throws where the layout is read as a tree (`useLayoutOrder`).

/** The list the node types are contributed to (`ReorderNodes.NodeType`, reorder/node-types). */
const NODE_TYPE_LIST = "reorder.node-types.node-type";
/** The committed catalog of every web list entry's fact (codegen's list-catalog-gen). */
/**
 * The web-list manifest's module, imported at the call with a computed
 * specifier: `./equin check` regenerates the manifests in the same process, and
 * a static import would freeze the previous run's copy
 * (cli:codegen-manifests-not-frozen).
 */
const WEB_LISTS_MODULE = [
  "@plugins/framework/plugins/list-catalog/plugins/web-lists",
  "core",
].join("/");
const ENTRIES_PATH =
  "plugins/framework/plugins/server-core/core/web-list-entries.generated.json";

/** A committed layout file's path: `config/<declaring plugin path>/<key>.jsonc`. */
export function layoutFileOf(
  list: Pick<WebListDeclaration, "plugin" | "key">,
): string {
  return `config/${asPath(list.plugin as PluginId)}/${list.key}.jsonc`;
}

/** The node types a layout's `{ type }` nodes name, at any depth, in order. */
function nodeTypesIn(tree: ReorderTree): string[] {
  const out: string[] = [];
  for (const node of tree) {
    const n = normalizeNode(node);
    if (n.kind === "node") {
      out.push(n.type);
      if (n.members) out.push(...nodeTypesIn(n.members));
    }
  }
  return out;
}

/**
 * What is wrong with one committed layout: a node in a slot whose host draws
 * items only, or a node of a type no plugin registers. Empty when it is clean.
 */
export function layoutNodeViolations(
  list: Pick<WebListDeclaration, "id" | "meta">,
  file: string,
  tree: ReorderTree,
  knownTypes: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  for (const type of nodeTypesIn(tree)) {
    if (!list.meta.layoutNodes) {
      out.push(
        `${file}: a "${type}" node in ${list.id}, whose host draws its items only (declared \`layout: "items"\`) — remove it`,
      );
    } else if (!knownTypes.has(type)) {
      out.push(
        `${file}: a node of type "${type}" in ${list.id}, which no plugin registers (known: ${[...knownTypes].sort().join(", ")})`,
      );
    }
  }
  return out;
}

/** The node types registered, read from the committed web-list catalog. */
export function registeredNodeTypes(entriesJson: string): Set<string> {
  const entries = JSON.parse(entriesJson) as {
    list: string;
    fact: { nodeType?: { type?: unknown } };
  }[];
  const types = new Set<string>();
  for (const e of entries) {
    if (e.list !== NODE_TYPE_LIST) continue;
    const type = e.fact.nodeType?.type;
    if (typeof type !== "string") {
      throw new Error(
        `reorder:layout-nodes: a ${NODE_TYPE_LIST} entry carries no string nodeType.type`,
      );
    }
    types.add(type);
  }
  if (types.size === 0) {
    throw new Error(
      `reorder:layout-nodes: no ${NODE_TYPE_LIST} entry in ${ENTRIES_PATH} — the list was renamed, or the catalog is not built`,
    );
  }
  return types;
}

const check: Check = {
  id: "reorder:layout-nodes",
  description:
    'Every committed reorder layout (config/**/<slot>.jsonc) places nodes only in a slot whose layout may carry them (not declared `layout: "items"`), and only nodes of a registered node type.',
  async run(ctx): Promise<CheckResult> {
    const repo = await ctx.repo();
    const entriesJson = await repo.read(ENTRIES_PATH);
    if (entriesJson === null) {
      throw new Error(`reorder:layout-nodes: ${ENTRIES_PATH} is missing`);
    }
    const knownTypes = registeredNodeTypes(entriesJson);
    const { webLists } = (await import(WEB_LISTS_MODULE)) as {
      webLists: readonly WebListDeclaration[];
    };
    const violations: string[] = [];
    await Promise.all(
      webLists
        .filter((l) => l.meta.reorderable)
        .map(async (list) => {
          const file = layoutFileOf(list);
          const text = await repo.read(file);
          if (text === null) return; // no committed layout: nothing placed
          const doc = parseConfigText(file, text) as { items?: ReorderTree };
          violations.push(
            ...layoutNodeViolations(list, file, doc.items ?? [], knownTypes),
          );
        }),
    );
    if (violations.length === 0) return { ok: true };
    violations.sort();
    return {
      ok: false,
      message: `${violations.length} committed layout node(s) the slot cannot draw:\n  ${violations.join("\n  ")}`,
      hint: 'No flaw: a layout is user-authored data the type system cannot see. Remove the node from the layout file; or, if the slot\'s host does draw its layout as a tree (useSlotLayout), drop its `layout: "items"` declaration.',
    };
  },
};

export default check;
