import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";

export { PendingTurn } from "./internal/registry";
export type { PendingTurnEntry } from "./internal/registry";
export { automaticTurnReadiness } from "./internal/readiness";
export type { HeldTurn, TurnReadiness } from "./internal/readiness";
export { submitAutomaticTurn } from "./internal/submit";
export { automaticTurnComing } from "./internal/coming";
export type {
  AutomaticSubmitOutcome,
  AutomaticTurnKind,
  StoppedTurn,
} from "./internal/submit";

export default {
  description:
    "Whether the app may type an automatic turn into a conversation now: automaticTurnReadiness(conversationId, { own? }) — held while the conversation is stopped (gone / done — no agent, and an automatic turn never resumes one), the agent is busy, waits on the user (waitingFor), or another plugin's PendingTurn contribution says a turn of its own goes first; ready otherwise; automaticTurnComing — whether an agent that reads idle is about to take a turn on its own (one typed and not started, or a PendingTurn), which its lagging status does not show yet; and submitAutomaticTurn, the send after a `ready`, which answers a conversation that stopped in between as the same held: stopped (never a throw). Every automatic sender asks it, so two senders woken by the same status change cannot type into each other's turn. Names no sender.",
} satisfies ServerPluginDefinition;
