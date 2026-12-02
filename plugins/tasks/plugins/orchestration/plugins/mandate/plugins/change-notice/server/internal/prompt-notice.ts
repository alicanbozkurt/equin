import { z } from "zod";
import { isPartialStart } from "@plugins/framework/plugins/server-core/core";
import { getAllDescriptors, watchConfig } from "@plugins/config_v2/server";
import { isPromptField } from "@plugins/config_v2/plugins/prompts/core";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { CompactionContext } from "@plugins/conversations/plugins/compaction-context/server";
import { forgetNotices } from "@plugins/conversations/plugins/system-prompt/plugins/composer/server";
import { listActiveConversations } from "@plugins/tasks/plugins/tasks-core/server";
import { COMPACTION_LEAD, PROMPT_EDIT_LEAD, RESPAWN_LEAD } from "./notice";
import { sendSectionNotice, typeSections } from "./send";

/**
 * How long a prompt must go without an edit before its new version is sent:
 * the user is taken to be still typing below it. The same quiet as a page's
 * instructions (agent-access's `INSTRUCTIONS_SETTLE_SECONDS`), applied by the
 * jobs queue's settle — the push-side twin of that gate's pull-time check.
 */
const PROMPT_SETTLE_MS = 10_000;

/**
 * When the user edits a prompt an agent's system prompt is written from, every
 * running agent that follows another version of a section it changes is sent
 * the section as it reads now — once the edits settled, never per keystroke.
 *
 * Which sections: every `render` one (a section written from prompt fields —
 * a `listing` is data, which no prompt edit moves), and of those only the ones
 * whose current version the agent does not follow already (`onlyChanged`):
 * so a worker is not told about a supervisor-only prompt, and a version is
 * sent to a conversation once. The run renders the config as it is THEN; the
 * event carries no text.
 */
export const promptEditNoticeJob = defineJob({
  name: "change-notice.prompt-edit",
  description:
    "When a config holding an agent prompt is edited, sends each running agent every system-prompt section written from prompts whose current version it does not follow yet, rendered again, as an informational turn — once the edits have settled (no change for 10 s), never per keystroke.",
  hold: "instant",
  input: z.object({}),
  event: z.never(),
  dedup: {
    key: () => "prompts",
    settle: { quietMs: PROMPT_SETTLE_MS, maxWaitMs: 120_000 },
  },
  run: async () => {
    const live = await listActiveConversations();
    await Promise.all(
      live.map((c) =>
        sendSectionNotice(c, {
          lead: PROMPT_EDIT_LEAD,
          pick: (s) => s.render !== undefined,
          onlyChanged: true,
          reconnectMcp: false,
        }),
      ),
    );
  },
});

/**
 * For the life of the process: an edit of any registered config that holds a
 * prompt field queues {@link promptEditNoticeJob}. Derived from the configs,
 * so a prompt added later is covered with nothing to list. Not in a process
 * that started only some plugins (a job): it holds only their configs, and the
 * serving backend watches them all.
 */
export function watchPromptConfigs(): void {
  if (isPartialStart()) return;
  for (const [, descriptor] of getAllDescriptors()) {
    if (!Object.values(descriptor.fields).some(isPromptField)) continue;
    let first = true;
    watchConfig(descriptor, () => {
      // `watchConfig` answers once on subscribe: that is no edit.
      if (first) {
        first = false;
        return;
      }
      void promptEditNoticeJob.enqueue({});
    });
  }
}

/**
 * A spawn found that an earlier notice in the conversation carries another
 * version of a section than its new system prompt (composer's
 * `conversations.system-prompt.notice-stale`): that notice would keep
 * replacing it, so the current version is sent as a notice again. The agent is
 * coming up, so the turn is held and typed once it is.
 */
export const respawnNoticeJob = defineJob({
  name: "change-notice.respawn",
  description:
    "When an agent restarts while an earlier change notice in its conversation still carries an older version of a system-prompt section, sends the current version of the sections that differ as an informational turn, so the old notice no longer replaces them.",
  hold: "instant",
  input: z.object({ conversationId: z.string() }),
  event: z.object({ conversationId: z.string() }).passthrough(),
  dedup: { key: (input) => input.conversationId },
  run: async ({ input }) => {
    await typeSections(input.conversationId, {
      lead: RESPAWN_LEAD,
      pick: (s) => s.render !== undefined,
      onlyChanged: true,
    });
  },
});

/**
 * A compaction folds the notices away: the agent follows its system prompt
 * again, which may be older than what the notices carried. The record is
 * reset to that, and a section whose system-prompt version is not current is
 * sent again as a notice — after the compaction, as an event turn, so no hook
 * output cap applies. Nothing is handed back in the hook itself.
 */
export const compactionNoticeJob = defineJob({
  name: "change-notice.after-compaction",
  description:
    "After an agent's context is compacted (its earlier change notices folded into the summary), sends the system-prompt sections whose current version its system prompt does not carry, as an informational turn.",
  hold: "instant",
  input: z.object({ conversationId: z.string() }),
  event: z.never(),
  dedup: { key: (input) => input.conversationId },
  run: async ({ input }) => {
    await typeSections(input.conversationId, {
      lead: COMPACTION_LEAD,
      pick: (s) => s.render !== undefined,
      onlyChanged: true,
    });
  },
});

export const noticesAfterCompaction = CompactionContext({
  id: "system-prompt-notices",
  size: "whole",
  restore: async (conversationId) => {
    await forgetNotices(conversationId);
    await compactionNoticeJob.enqueue({ conversationId });
    return "";
  },
});
