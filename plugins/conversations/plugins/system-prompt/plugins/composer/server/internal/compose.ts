import { serveCollection } from "@plugins/network/plugins/live/server";
import { reportServerError } from "@plugins/framework/plugins/server-core/core";
import { crashFieldsOf } from "@plugins/packages/plugins/error-subject/core";
import {
  wrapContextSection,
  wrapPreprompt,
} from "@plugins/conversations/plugins/transcript-source/core";
import {
  conversationSystemPrompt,
  PREPROMPT_SECTION_ID,
  type SystemPromptSectionRecord,
} from "@plugins/conversations/plugins/system-prompt/core";
import {
  SystemPrompt,
  type SystemPromptSection,
} from "@plugins/conversations/plugins/system-prompt/server";
import {
  heldAfterCompaction,
  heldAfterNotice,
  heldAtSpawn,
  owedSections,
  type RenderedSection,
  type SectionRefresh,
} from "./held";
import { conversationSystemPromptExt, systemPromptNoticeStale } from "./tables";

export type { SectionRefresh } from "./held";

/** A rendered body as the system prompt carries it: wrapped, `null` blank. */
function wrapped(
  section: SystemPromptSection,
  text: string | null,
): RenderedSection {
  return {
    section: {
      id: section.id,
      label: section.label,
      prompted: section.render !== undefined,
      followsMandate: section.followsMandate,
    },
    wrapped:
      text === null || text.trim() === ""
        ? null
        : wrapContextSection(section.id, section.label, text),
  };
}

// The context card's read: a primary-key seek of the conversation's last
// composition, sent to its own conversation's readers alone.
export const conversationSystemPromptServed = serveCollection(
  conversationSystemPrompt,
  { from: conversationSystemPromptExt },
);

/**
 * What a section that threw is replaced by: the agent learns guidance is
 * missing rather than silently running without it. The throw is reported.
 */
function failedSectionNotice(id: string, message: string): string {
  return (
    `## Context section "${id}" unavailable\n\n` +
    `This section failed to render (${message}) and has been reported. ` +
    `Its guidance is missing from this session.`
  );
}

/** Every contributed section, in id order (the order they are joined in). */
function sectionsInOrder(): SystemPromptSection[] {
  return [...SystemPrompt.Section.getContributions()].sort((a, b) =>
    a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
}

function renderSections(
  sections: readonly SystemPromptSection[],
  conversationId: string,
): Promise<{ section: SystemPromptSection; text: string | null }[]> {
  return Promise.all(
    sections.map(async (section) => ({
      section,
      text: await renderSection(section, conversationId),
    })),
  );
}

async function renderSection(
  section: SystemPromptSection,
  conversationId: string,
): Promise<string | null> {
  try {
    const body =
      section.render !== undefined
        ? await section.render(conversationId)
        : await section.listing(conversationId);
    if (body === null || body.trim() === "") return null;
    return `## ${section.heading}\n\n${body}`;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[system-prompt] section "${section.id}" failed:`, err);
    reportServerError({
      message: `System-prompt section "${section.id}" failed: ${message}`,
      ...crashFieldsOf(err),
    });
    return failedSectionNotice(section.id, message);
  }
}

/**
 * Everything equin appends to Claude Code's own system prompt for one spawn of
 * the conversation's agent: its preprompt (`<special_instructions>`, first),
 * then every `SystemPrompt.Section` in id order. `undefined` when there is
 * nothing to append.
 *
 * Call it right before the process starts — never earlier (a queued spawn
 * would start on what was true when it was queued) — with the preprompt the
 * conversation runs under (its text; the caller owns that record). It records
 * what it composed, section by section, for the context card.
 *
 * A section that throws is reported and replaced by a notice: one broken
 * plugin never stops an agent from starting.
 */
export async function composeSystemPromptAppend(
  conversationId: string,
  preprompt: string | undefined,
): Promise<string | undefined> {
  const [rendered, previous] = await Promise.all([
    renderSections(sectionsInOrder(), conversationId),
    conversationSystemPromptExt.get(conversationId),
  ]);

  const parts: { record: SystemPromptSectionRecord; text: string }[] = [];
  if (preprompt) {
    const text = wrapPreprompt(preprompt);
    parts.push({
      record: {
        id: PREPROMPT_SECTION_ID,
        label: "Preprompt",
        chars: text.length,
      },
      text,
    });
  }
  const sections = rendered.map(({ section, text }) => wrapped(section, text));
  for (const { section, wrapped: text } of sections) {
    if (text === null) continue;
    parts.push({
      record: { id: section.id, label: section.label, chars: text.length },
      text,
    });
  }
  const { held, stale } = heldAtSpawn(sections, previous);

  await conversationSystemPromptExt.upsert(conversationId, {
    sections: parts.map((p) => p.record),
    held,
  });
  // The agent would follow an older notice over this system prompt: have the
  // current version sent as a notice too (typed once the agent is up).
  if (stale) await systemPromptNoticeStale.emit({ conversationId });
  return parts.length === 0 ? undefined : parts.map((p) => p.text).join("\n\n");
}

/**
 * What a change notice hands a running agent, and how to record that it did —
 * each section's version is recorded only once the notice carrying it was
 * typed, so a notice that failed leaves it owed.
 */
export interface SectionDelivery {
  sections: SectionRefresh[];
  /** Record every section in {@link sections} as held at the version sent. */
  markDelivered(): Promise<void>;
}

/**
 * What the sections `pick` selects say now, for a running agent whose system
 * prompt was fixed at its spawn — rendered again in id order: what each says
 * now, or that one the agent follows no longer applies. A section empty both
 * for the agent and now is left out; with `onlyChanged`, so is one the agent
 * already follows at its current version (its latest notice's, else its
 * system prompt's — `held`).
 *
 * The mandate change notice picks every section that `followsMandate`, all of
 * them (`onlyChanged: false`: the mandate moved, so each is restated); a
 * prompt edit, a spawn under an older notice and a compaction pick by what
 * changed. Renders exactly as a spawn would (a throwing section is reported
 * and replaced by its notice).
 */
export async function refreshSections(
  conversationId: string,
  pick: (section: SystemPromptSection) => boolean,
  opts: { onlyChanged: boolean },
): Promise<SectionDelivery> {
  const [rendered, record] = await Promise.all([
    renderSections(sectionsInOrder().filter(pick), conversationId),
    conversationSystemPromptExt.get(conversationId),
  ]);
  const { sections, sent } = owedSections(
    rendered.map(({ section, text }) => wrapped(section, text)),
    record?.held ?? {},
    new Set(record?.sections.map((s) => s.id) ?? []),
    opts,
  );
  return {
    sections,
    markDelivered: async () => {
      if (Object.keys(sent).length === 0) return;
      const row = await conversationSystemPromptExt.get(conversationId);
      await conversationSystemPromptExt.upsert(conversationId, {
        sections: row?.sections ?? [],
        held: heldAfterNotice(row?.held ?? {}, sent),
      });
    },
  };
}

/**
 * The agent's context was compacted: the notices it had been typed are folded
 * into the summary, so it follows its system prompt again. Records that; a
 * section whose system-prompt version is not the current one is then owed a
 * notice, which `refreshSections` with `onlyChanged` finds.
 */
export async function forgetNotices(conversationId: string): Promise<void> {
  const row = await conversationSystemPromptExt.get(conversationId);
  if (row === undefined) return;
  await conversationSystemPromptExt.upsert(conversationId, {
    sections: row.sections,
    held: heldAfterCompaction(row.held),
  });
}
