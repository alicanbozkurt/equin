import type { RenderResult } from "@testing-library/react";
import { renderWithTransport } from "@plugins/primitives/plugins/networking/web/testing";
import { PluginProvider } from "@plugins/framework/plugins/web-sdk/core";
import { MarkdownRenderer } from "../internal/markdown-renderer";

/**
 * `<Markdown>`'s renderer, mounted at once (no lazy chunk, no plugins, so no
 * enhancers) —
 * for a token family's read contract: its token, written in markdown, is
 * claimed before the parse and drawn by its read form as ONE element.
 */
export function renderMarkdownNow(
  source: string,
  props: { breaks?: boolean; inline?: boolean } = {},
): RenderResult {
  return renderWithTransport(
    <PluginProvider plugins={[]}>
      <MarkdownRenderer {...props}>{source}</MarkdownRenderer>
    </PluginProvider>,
  );
}

/** The claimed tokens of a family in a rendered tree, by family id. */
export function tokenElementsIn(
  container: Element,
  familyId: string,
): Element[] {
  return [...container.querySelectorAll(`[data-family="${familyId}"]`)];
}
