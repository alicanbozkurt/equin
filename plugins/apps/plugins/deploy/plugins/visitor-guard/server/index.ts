import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { visitorGuardSaltNeverMirrored } from "./internal/mirror";

export { classifyVisitor } from "./internal/classify";
export { ipHash } from "./internal/ip-hash";
export type { VisitorGuardDb } from "./internal/ip-hash";

export default {
  description:
    "classifyVisitor({ honeypot, elapsedMs, userAgent }) — accepted, or spam with its reason (honeypot filled, sent under three seconds, a crawler or HTTP library's user agent); ipHash(db, ip) — sha256 of the install's salt and the IP, the salt one row of visitor_guard_salt (created on first use, declared NeverMirrored so it never leaves the box).",
  contributions: [visitorGuardSaltNeverMirrored],
} satisfies ServerPluginDefinition;
