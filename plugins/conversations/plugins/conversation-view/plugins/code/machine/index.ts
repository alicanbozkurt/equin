import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { Trigger } from "@plugins/infra/plugins/events/server";
import { conversationTurnCompleted } from "@plugins/conversations/server";
import {
  editedFileServed,
  editedFilesServed,
} from "./internal/edited-files-resource";
import { warmEditedFilesJob } from "./internal/warm-job";
import {
  keepEditedFilesLeases,
  restoreEditedFilesLeasesWarmup,
} from "./internal/restore-leases-warmup";

export default {
  description:
    "The edited-files live values, desktop-only half: a conversation's edited files measured from git in its worktree (paged by path, with the whole set's totals as its meta, and one file by path), watched while on screen and for a while after (left, or its agent's turn ended — so the open reads the held list), that while kept across a restart of the backend, so a host without the computer answers them unavailable.",
  contributions: [
    ...editedFilesServed.declare,
    ...editedFileServed.declare,
    Trigger({
      on: conversationTurnCompleted,
      do: warmEditedFilesJob,
      with: {},
      oneShot: false,
    }),
  ],
  register: [warmEditedFilesJob, restoreEditedFilesLeasesWarmup],
  // From here on, every lease change is saved for the next backend.
  onReady: keepEditedFilesLeases,
} satisfies MachinePluginDefinition;
