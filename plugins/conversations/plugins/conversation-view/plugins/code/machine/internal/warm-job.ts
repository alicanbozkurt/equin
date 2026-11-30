import { z } from "zod";
import { defineJob } from "@plugins/infra/plugins/jobs/server";
import { findWorkspaceOfConversation } from "@plugins/conversations/plugins/workspace/server";
import { hasCapability } from "@plugins/conversations/plugins/workspace/core";
import { warmEditedFiles } from "../../server/internal/watch-edited-files";

// Triggered on every conversationTurnCompleted: the agent just stopped, so the
// person is told and is likely to open the conversation. Its worktree's edited
// files are warmed — watched for a while, the first pass run now — so the open
// reads the held list instead of waiting on that pass (1–1.8 s under load,
// report-1795772285-py2gf3). Bounded by the memo's linger (at most 8 such
// checkouts, 10 min each); a later turn renews it.
export const warmEditedFilesJob = defineJob({
  name: "edited-files.warm",
  description:
    "Keeps a conversation's worktree edited-files list watched for a while after its agent's turn ends, so opening the conversation reads it at once.",
  // seconds: opens a checkout watch and runs its first git pass.
  hold: "seconds",
  input: z.object({}).passthrough(),
  event: z.object({ conversationId: z.string() }).passthrough(),
  dedup: "none",
  maxAttempts: 1,
  run: async ({ event }) => {
    const conversationId = event?.conversationId;
    if (!conversationId) return;
    const found = await findWorkspaceOfConversation(conversationId);
    if (!found.found) return;
    const { path, spec } = found.workspace;
    // A scratch workspace has no git: nothing reads its edited files.
    if (path === "" || !hasCapability(spec.kind, "git")) return;
    await warmEditedFiles(path);
  },
});
