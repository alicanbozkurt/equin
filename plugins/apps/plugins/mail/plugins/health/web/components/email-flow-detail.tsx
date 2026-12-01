import type { ComponentType } from "react";
import type { EmailHopId } from "../../core";
import { EmailFlow } from "../slots";
import { useEmailFlow } from "../internal/use-email-flow";
import { EmailFlowView } from "./email-flow";

/** The Email row's live detail: the path as it stands, each step's callout its owner's. */
export function EmailFlowDetail() {
  const flow = useEmailFlow();
  const hops = EmailFlow.Hop.useContributions();
  const leads = EmailFlow.Lead.useContributions();
  const callouts = new Map<EmailHopId, ComponentType>();
  for (const h of hops)
    if (h.Callout !== undefined) callouts.set(h.hop, h.Callout);
  return (
    <EmailFlowView
      flow={flow}
      callouts={callouts}
      leads={leads.map((l) => (
        <l.Line key={l.id} />
      ))}
    />
  );
}
