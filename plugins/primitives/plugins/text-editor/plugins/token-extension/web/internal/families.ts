import { useSyncExternalStore, type ReactNode } from "react";
import {
  createSourcedRegistry,
  tokenExtension,
  type InlineTokenExtension,
  type InlineTokenNode,
  type TokenFields,
  type TokenRead,
} from "@plugins/primitives/plugins/text-editor/plugins/token-extension/core";

/**
 * A family's read, erased to the one shape a registry holds: `render` takes the
 * raw match and reads the family's own fields out of it with the family's own
 * `fieldsOf`, so no caller ever hands a family fields typed for another.
 */
export type TokenFamilyRead =
  | {
      readonly kind: "token";
      readonly layout: "inline" | "block";
      render(match: RegExpExecArray, token: string): ReactNode | null;
    }
  | { readonly kind: "markup"; readonly reason: string };

/**
 * One inline token family as every TEXT ADDRESSED TO AN AGENT knows it: how
 * the editor finds and materializes it (`extension`) and how every read-only
 * surface draws it (`read`). Both halves are registered together, so a family
 * cannot reach the editor without saying how it reads.
 */
export interface TokenFamily {
  readonly extension: InlineTokenExtension;
  readonly read: TokenFamilyRead;
}

const registry = createSourcedRegistry<TokenFamily>();

/** Erase a typed read against the node whose fields it reads. */
export function familyRead<F extends TokenFields>(
  node: InlineTokenNode<F>,
  read: TokenRead<F>,
): TokenFamilyRead {
  if (read.kind === "markup") return read;
  return {
    kind: "token",
    layout: read.layout,
    render(match, token) {
      const fields = node.fieldsOf(match);
      return fields === null ? null : read.render(fields, token);
    },
  };
}

/**
 * Register a token family: the editor reads it into a node and every read
 * surface (`<Markdown>`) draws it with `read`. Returns its unregister.
 */
export function registerTokenFamily<F extends TokenFields>(spec: {
  id: string;
  node: InlineTokenNode<F>;
  pattern: RegExp;
  /** The token may hold newlines — see `InlineTokenExtension.spansLines`. */
  spansLines?: boolean;
  read: TokenRead<F>;
}): () => void {
  const { id, node, pattern, spansLines, read } = spec;
  return registry.register({
    extension: tokenExtension({ id, node, pattern, spansLines }),
    read: familyRead(node, read),
  });
}

/**
 * Register a LOOKUP for a set of families not knowable yet (a family that is
 * itself a registry, as inline chips are), with how it reports a change.
 * The source should return STABLE objects for unchanged entries.
 */
export function registerTokenFamilySource(
  source: () => readonly TokenFamily[],
  onChange: (listener: () => void) => () => void,
): () => void {
  return registry.registerSource(source, onChange);
}

/**
 * Every registered family, sources expanded. Read at CALL time, never
 * memoized: families register as the plugin tiers load. A render that derives
 * from it reads {@link useTokenFamilies}.
 */
export function tokenFamilies(): readonly TokenFamily[] {
  return registry.all();
}

/**
 * {@link tokenFamilies} for a render: the same set, as a value that changes
 * identity exactly when the set changes (a family registering late), so a
 * read surface derives from it in a `useMemo` and re-renders when it moves.
 */
export function useTokenFamilies(): readonly TokenFamily[] {
  return useSyncExternalStore(
    registry.subscribe,
    registry.snapshot,
    registry.snapshot,
  );
}
