import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { MailEnrichers } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { sortingEnricher } from "./internal/enricher";
import {
  mailSortingModelJob,
  mailSortingModelNewJob,
} from "./internal/model-job";
import { mailSortingStatusServed } from "./internal/status";
import { startStage2 } from "./internal/lifecycle";

export { callModel } from "./internal/model-call";
export { kickModel, userZone } from "./internal/model-job";

export default {
  description:
    "Mail v2 sorting, desktop half: stage 2 — the Mail cache's sorting enricher (a thread whose newest received message stage 1 left unsorted is read in full once, in the cache's on-screen-first order, and its messages queued), the health report's mail-sorting.status (waiting, failed, Claude Code's readiness), and the mail-sorting.model job (up to 8 queued messages per Haiku call, no tools, the answer schema-checked: bundle, needs you, the one fact — code, bill, booking, delivery… — with its times turned into instants, and the card's links picked from the message's own; the sender memo learns from each answer; a usage limit waited out, a failing call retried then the message marked failed, failed messages re-queued when Claude Code is ready again).",
  register: [mailSortingModelJob, mailSortingModelNewJob],
  contributions: [
    MailEnrichers.Enricher(sortingEnricher),
    ...mailSortingStatusServed.declare,
  ],
  onReady: startStage2,
} satisfies MachinePluginDefinition;
