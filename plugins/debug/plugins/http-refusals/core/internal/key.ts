import { RESOURCE_HTTP_ROUTE } from "@plugins/network/plugins/live/plugins/resource-protocol/core";
import type { RefusalLine } from "./line";

/**
 * What the unusual-refusals watch counts a refusal under: the route (or the
 * unmatched path's first two segments), its status, and the refusal's kind
 * when its body names one.
 */
export interface RefusalKey {
  /** The one string the counts are kept under. */
  key: string;
  /** The route the refusal was answered on, `METHOD /path` — see {@link refusalKeyOf}. */
  route: string;
  status: number;
  /** The refusal's own name for itself (`reason` / `code` of a JSON body), or null. */
  kind: string | null;
}

// A refusal's JSON body names its kind in `reason` and/or `code` (endpoints'
// `{ reason: "refused", code: "missing" }`, the agent-write gate's
// `{ reason: "agent-write-refused" }`, JSON-RPC's `{ error: { code: -32000 } }`,
// a validation 400's `{ error: "Validation failed", issues: [...] }`).
// The line keeps only the body's first 300 characters, so a long body is cut
// mid-JSON: read the fields from the text, not by parsing it.
//
// A kind is a NAME, never a message: a value with a digit (an id, a count) or
// longer than 40 characters is not one, so `{ error: "No task t-123" }` keys
// as kindless instead of one key per id. `code` is read before the first `[`
// only: a validation body's per-issue codes vary with which field failed.
const REASON_RE = /"(?:reason|error)"\s*:\s*"([^"\\]{1,80})"/;
const CODE_RE = /"code"\s*:\s*(?:"([^"\\]{1,80})"|(-?\d{1,9})\b)/;
const KIND_NAME_RE = /^[A-Za-z][A-Za-z _.:-]{0,39}$/;

/** The kind a refusal's body names for itself, or null when it names none. */
export function refusalKindOf(message: string | null): string | null {
  if (message === null || !message.trimStart().startsWith("{")) return null;
  const parts: string[] = [];
  const reason = REASON_RE.exec(message)?.[1];
  if (reason !== undefined && KIND_NAME_RE.test(reason)) parts.push(reason);
  const head = message.split("[", 1)[0]!;
  const code = CODE_RE.exec(head);
  const codeName = code?.[1] ?? code?.[2];
  if (
    codeName !== undefined &&
    (code?.[2] !== undefined || KIND_NAME_RE.test(codeName))
  )
    parts.push(codeName);
  return parts.length === 0 ? null : parts.join("/");
}

/**
 * The route a refusal is counted under:
 * - the matched route key;
 * - for the live-state read (`GET /api/resources/:key`), the resource it read
 *   (`GET /api/resources/files.computer.stat`): each resource is its own
 *   endpoint behind one route, and counting them as one would let a common
 *   resource's refusals hide a rare one's;
 * - unmatched: `GET (unmatched) /api/mcp` — the path's first two segments, so
 *   one caller's unknown path is told from another's without a key per id.
 *
 * The path is the caller's to choose, so only the owner's requests key on it
 * (a line from before callers were logged counts as the owner's): a visitor's
 * or a stranger's resource read and unmatched path count under the route
 * alone (`GET (unmatched)`), or a scanner would mint a key — and a "new"
 * report — per path it tries.
 */
export function refusalRouteOf(
  line: Pick<RefusalLine, "route" | "method" | "path" | "caller">,
): string {
  const owner = line.caller === undefined || line.caller.principal === "owner";
  if (line.route !== null)
    return owner && line.route === RESOURCE_HTTP_ROUTE
      ? `${line.method} ${line.path}`
      : line.route;
  if (!owner) return `${line.method} (unmatched)`;
  const segments = line.path
    .split("/")
    .filter((s) => s !== "")
    .slice(0, 2);
  return `${line.method} (unmatched) /${segments.join("/")}`;
}

export function refusalKeyOf(line: RefusalLine): RefusalKey {
  const route = refusalRouteOf(line);
  const kind = refusalKindOf(line.message);
  return {
    key: `${line.status} ${route}${kind === null ? "" : ` [${kind}]`}`,
    route,
    status: line.status,
    kind,
  };
}

/** The key a refusal kind is judged "new" under across routes: `<status> [<kind>]`. */
export function refusalKindKey(status: number, kind: string): string {
  return `${status} [${kind}]`;
}
