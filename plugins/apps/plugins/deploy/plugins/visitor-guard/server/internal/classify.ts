import { isBotUserAgent } from "@plugins/apps/plugins/deploy/plugins/analytics/plugins/host-only/server";
import { MIN_HUMAN_ELAPSED_MS, type VisitorClassification } from "../../core";

/**
 * Is this a person? Every signal is server-side and cheap: the hidden
 * honeypot field filled, the form sent faster than a person could fill it,
 * or a crawler / HTTP library's user agent. First match names the reason.
 */
export function classifyVisitor(input: {
  honeypot: string;
  elapsedMs: number;
  userAgent: string;
}): VisitorClassification {
  if (input.honeypot.trim() !== "")
    return { verdict: "spam", reason: "honeypot" };
  if (input.elapsedMs < MIN_HUMAN_ELAPSED_MS)
    return { verdict: "spam", reason: "too-fast" };
  if (isBotUserAgent(input.userAgent))
    return { verdict: "spam", reason: "bot-user-agent" };
  return { verdict: "accepted" };
}
