import type { ComponentType } from "react";
import { defineSlot } from "@plugins/framework/plugins/web-sdk/core";
import type { Hook } from "@plugins/framework/plugins/hook-value/core";
import type { EmailHopId, EmailHopStatus } from "../core";

/**
 * One step of the path a mail takes, contributed by the plugin that owns its
 * facts. The Email row knows no owner: it orders steps by `EMAIL_HOP_IDS`
 * and calls each `useHop` once, always mounted (`EmailHopProbes`).
 */
export interface EmailHop {
  hop: EmailHopId;
  /** The step's name on the path ("Resend", "MX record"). */
  name: string;
  /**
   * The step's verdict, on every render of the page (it colours the report's
   * dot while the report is closed). Read a resident live value; never fetch.
   */
  useHop: Hook<() => EmailHopStatus>;
  /**
   * The diagnosis and its fix, drawn under the step only while it is the one
   * that explains the row (`emailFlow`'s focus). Reads its own facts.
   */
  Callout?: ComponentType;
}

/** A line above the path ("Canary every 4 h · sent 4:12 PM, seen 4:12 PM"). */
export interface EmailLead {
  id: string;
  Line: ComponentType;
}

export const EmailFlow = {
  Hop: defineSlot<EmailHop>({ docLabel: (h) => h.hop }),
  Lead: defineSlot<EmailLead>({ docLabel: (l) => l.id }),
};
