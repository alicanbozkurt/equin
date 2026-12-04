import { useMemo } from "react";
import type { ComponentType } from "react";
import {
  UNSAFE_unsealSlotComponent,
  type SealContributions,
} from "@plugins/framework/plugins/web-sdk/core";
import { ActiveData } from "../slots";
import type { ActiveDataBlockContribution } from "../slots";
import { parseAttrs, TAG_ATTRS_SOURCE } from "./tag-attrs";
import { isBlockForm } from "../../core";
import {
  useTokenFamilies,
  type TokenFamily,
} from "@plugins/primitives/plugins/text-editor/plugins/token-extension/web";
import { scanTokens } from "@plugins/primitives/plugins/text-editor/plugins/token-extension/core";
import { useActiveDataVoice, type ActiveDataVoice } from "./voice";

type SealedBlockContribution = SealContributions<ActiveDataBlockContribution>;

type EchoComponent = NonNullable<ActiveDataBlockContribution["echo"]>;

export type ActiveDataSegment =
  | {
      type: "markdown";
      text: string;
      /** Where `text` starts in the raw text. */
      start: number;
    }
  | {
      /** A tag the user wrote back, drawn by its contribution's `echo`. */
      type: "echo";
      tag: string;
      component: EchoComponent;
      content: string;
      attrs: Record<string, string>;
    }
  | {
      type: "block";
      tag: string;
      component: ComponentType<{
        content: string;
        attrs: Record<string, string>;
      }>;
      content: string;
      attrs: Record<string, string>;
    };

/**
 * `text` with every code span and fenced code block blanked out (same length,
 * line breaks kept), so a tag written AS CODE — `` `</go>` `` in a sentence
 * about the tag — is not read as one. Markdown would render it as code, so the
 * segmenter must not pair it either; indices into the result are indices into
 * `text`.
 */
export function maskCode(text: string): string {
  const blank = (m: string) => m.replace(/[^\n]/g, " ");
  return text
    .replace(
      /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*$|(?![\s\S]))/gm,
      blank,
    )
    .replace(/(`+)[^`\n][^\n]*?\1/g, blank);
}

/**
 * `text` with every token of a family that spans lines (a pasted block)
 * blanked, same length, line breaks kept: a pasted agent reply is the user's
 * quote, so a `<go>` inside it is the text it was, never a tag.
 */
function maskSpanningTokens(
  text: string,
  families: readonly TokenFamily[],
): string {
  const spanning = families.map((f) => f.extension).filter((e) => e.spansLines);
  if (spanning.length === 0) return text;
  let out = "";
  let last = 0;
  for (const m of scanTokens(text, spanning)) {
    out += text.slice(last, m.start) + m.text.replace(/[^\n]/g, " ");
    last = m.end;
  }
  return out + text.slice(last);
}

export function buildSegments(
  rawText: string,
  contribs: SealedBlockContribution[],
  voice: ActiveDataVoice = "agent",
  families: readonly TokenFamily[] = [],
): ActiveDataSegment[] {
  // An agent's tags are its blocks; the user's text holds only the tags it
  // can write back (those with an `echo`) — any other stays its characters.
  const blockContribs =
    voice === "user" ? contribs.filter((c) => c.echo) : contribs;
  if (blockContribs.length === 0) {
    return rawText ? [{ type: "markdown", text: rawText, start: 0 }] : [];
  }

  const escaped = blockContribs
    .map((c) => c.tag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const re = new RegExp(
    `<(${escaped})${TAG_ATTRS_SOURCE}?>([\\s\\S]*?)<\\/\\1>`,
    "g",
  );

  const segments: ActiveDataSegment[] = [];
  let cursor = 0;
  let m: RegExpExecArray | null;
  const masked = maskSpanningTokens(maskCode(rawText), families);

  while ((m = re.exec(masked)) !== null) {
    // Matched on the masked text; the body is read back from the raw one (it
    // ends right before the `</tag>`).
    const end = m.index + m[0].length;
    const inner = rawText.slice(
      end - m[1]!.length - 3 - m[3]!.length,
      end - m[1]!.length - 3,
    );
    const contrib = blockContribs.find((c) => c.tag === m![1])!;
    // An inline-capable tag is a block exactly when its body is in block form
    // — the one shape rule the draft and the sent message read too. Where it
    // sits does not matter: `Pick one: <go>` ending a line of prose is a block,
    // the prose before it its own markdown; `<tag>one line</tag>` stays in the
    // markdown and renders through `inline`.
    const inlineCapable = voice === "user" ? true : !!contrib.inline;
    if (inlineCapable && !isBlockForm(inner)) {
      continue;
    }
    if (m.index > cursor) {
      const text = rawText.slice(cursor, m.index);
      if (text.trim()) segments.push({ type: "markdown", text, start: cursor });
    }

    const tag = m[1]!;
    const attrStr = (m[2] ?? "").trim();
    const content = inner.trim();
    const attrs = attrStr ? parseAttrs(attrStr) : {};

    if (voice === "user") {
      segments.push({
        type: "echo",
        tag,
        component: contrib.echo!,
        content,
        attrs,
      });
      cursor = end;
      continue;
    }
    segments.push({
      type: "block",
      tag,
      // UNSAFE: spliced into foreign markdown ReactNode tree.
      component: UNSAFE_unsealSlotComponent(contrib.component),
      content,
      attrs,
    });
    cursor = end;
  }

  if (cursor < rawText.length) {
    const text = rawText.slice(cursor);
    if (text.trim()) segments.push({ type: "markdown", text, start: cursor });
  }

  return segments;
}

export function useActiveDataSegments(rawText: string): ActiveDataSegment[] {
  const contributions = ActiveData.Tag.useContributions();
  const voice = useActiveDataVoice();
  const families = useTokenFamilies();
  const blockContribs = useMemo(
    () =>
      contributions.filter(
        (c): c is SealedBlockContribution => c.display === "block",
      ),
    [contributions],
  );
  return useMemo(
    () => buildSegments(rawText, blockContribs, voice, families),
    [rawText, blockContribs, voice, families],
  );
}
