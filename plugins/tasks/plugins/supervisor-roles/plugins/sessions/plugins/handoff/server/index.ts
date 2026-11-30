import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { roleSessionSuccessor } from "./internal/successor";
import { decisionsCarry } from "./internal/carry-decisions";

export default {
  description:
    "A supervisor role session's hand-off (push-and-exit's handoff tool): its Handoff.Successor claims the role session's root conversation and records the note for the role's next session — a new task, which sessions' launch takes the note into, after the role's prompt — instead of a fresh conversation on the same task; and the decisions carry (SessionHandoff.Carry): the ending session's open decisions move to the new session's root.",
  contributions: [roleSessionSuccessor, decisionsCarry],
} satisfies ServerPluginDefinition;
