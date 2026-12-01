import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Core } from "@plugins/framework/plugins/web-sdk/core";
import { HealthReport } from "@plugins/shell/plugins/health-report/web";
import { EmailFlow } from "./slots";
import { EmailHopProbes } from "./components/hop-probes";
import { EmailFlowDetail } from "./components/email-flow-detail";
import { useEmailHealth } from "./internal/use-email-flow";

export { EmailFlow, type EmailHop, type EmailLead } from "./slots";
// The detail drawn from its parts: what an exhibit of the row renders, so it
// is the row itself, never a lookalike.
export { EmailFlowView } from "./components/email-flow";

export default {
  description:
    "The health report's Email row, drawn as the path a mail takes (EMAIL_HOP_IDS: the site, Resend, the MX record, Cloudflare Email Routing, Gmail, the Mail app): one dot per step, the rail green up to the first step that is not ok, the diagnosis (the step's own Callout) on the step that caused the failure — the last broken step before the first unreadable one, else the first broken — and who it affects. Owns the EmailFlow.Hop slot (each step contributed by the plugin that owns its facts, its verdict read by an always-mounted probe at the page root into a page store, a step not reported yet pending, never green) and EmailFlow.Lead (a line above the path). Knows no step's owner.",
  contributions: [
    // "each": wherever the plugin is held — the page root and every plugin
    // scope (a composition holding it only on demand, a demo) — so the row is
    // never left "Checking…" for want of its probes. Every scope's probes
    // read the same global facts, so they install equal verdicts.
    Core.Root({ component: EmailHopProbes, scope: "each" }),
    HealthReport.Row({
      kind: "status",
      id: "email",
      title: "Email",
      useStatus: useEmailHealth,
      component: EmailFlowDetail,
    }),
  ],
  slots: EmailFlow,
} satisfies PluginDefinition;
