import {
  SubscribeBodySchema,
  type SubscribeBody,
  type SubscribeResponse,
  type SubscribeSource,
} from "@plugins/apps/plugins/deploy/plugins/site-subscribers/plugins/intake/core";
import { MAX_VISITOR_ELAPSED_MS } from "@plugins/apps/plugins/deploy/plugins/visitor-guard/core";

/**
 * Subscribe is offered only for an address the server takes — its own schema
 * field, so the field never offers what the endpoint refuses.
 */
export function canSubscribe(email: string): boolean {
  return SubscribeBodySchema.shape.email.safeParse(email).success;
}

/**
 * The request body for `email`, sent `elapsedMs` after the field showed, from
 * `where`. The wait is clamped to the schema's ceiling: a page left open for
 * days is a person coming back, not a malformed request.
 */
export function subscribeBody(input: {
  email: string;
  source: SubscribeSource;
  honeypot: string;
  elapsedMs: number;
  where: { host: string; page: string };
}): SubscribeBody {
  return {
    email: input.email.trim(),
    source: input.source,
    honeypot: input.honeypot,
    elapsedMs: Math.min(
      MAX_VISITOR_ELAPSED_MS,
      Math.max(0, Math.round(input.elapsedMs)),
    ),
    host: input.where.host,
    page: input.where.page,
  };
}

/** Where the field stands: taking an address, or thanking for one. */
export type SubscribePhase =
  | { kind: "field"; notice: SubscribeNotice | null }
  | { kind: "subscribed"; email: string };

/** A signup that did not land — said inline, the typed address kept. */
export type SubscribeNotice =
  | { kind: "rate-limited"; retryAfterS: number }
  | { kind: "error"; message: string };

export const FIELD: SubscribePhase = { kind: "field", notice: null };

export function phaseAfter(
  response: SubscribeResponse,
  email: string,
): SubscribePhase {
  return response.kind === "subscribed"
    ? { kind: "subscribed", email }
    : {
        kind: "field",
        notice: { kind: "rate-limited", retryAfterS: response.retryAfterS },
      };
}
