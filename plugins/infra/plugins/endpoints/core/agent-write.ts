import { z } from "zod";
import { originOf } from "@plugins/infra/plugins/request-origin/core";
import { isMain } from "@plugins/infra/plugins/runtime-identity/core";
import { jsonResponse } from "@plugins/packages/plugins/floor-compat/core";
import { defineReportSink } from "@plugins/primitives/plugins/report-sink/core";
import {
  writeCallerOf,
  type EndpointAccess,
} from "@plugins/framework/plugins/principal/core";

/**
 * Main is read-only for agent sessions: on main's backend, a write carrying the
 * agent-origin headers (`originOf` says `agent` — every request an automated
 * browser session issues) is refused before its handler runs, unless its
 * endpoint declares itself safe for one. Design:
 * `research/2026-10-22-global-main-read-only-for-agent-sessions.md`.
 *
 * Why an endpoint opts OUT rather than in: a new endpoint is protected without
 * anyone remembering to ask. The arms are a closed union, so the reason is
 * stated and grep-able:
 *
 * - `"telemetry"` — writes only observability data (logs, latency samples,
 *   reports): an agent's session produces them like a user's, and refusing them
 *   would hide the agent's own failures.
 * - `"agent-control"` — only ever acts on the agent session's own writes (the
 *   agent-write ledger's revert).
 * - `"proposal"` — only ever stores a proposal the user reviews before
 *   anything else changes, and the files it references (`tasks/proposals`: a
 *   worktree hands an agent's edit of a record to main, and the user accepts
 *   or rejects it there).
 * - `"agent-channel"` — the agents' own API into main (the MCP transport, the
 *   compaction-context hook): each tool behind it is designed for agents and
 *   checks its own scope.
 * - `"build-control"` — main's auto-build and the gateway talking to main's
 *   backend about its own lifecycle (restart-skip adopt, the boot report);
 *   they change no user data.
 *
 * The same declaration admits a write from a TOOL (no browser behind it) on
 * main: see {@link agentWriteGate} and the main write gate design,
 * `research/2026-11-27-global-main-write-gate-privileged-access.md`.
 */
export type AgentWrite =
  | "telemetry"
  | "agent-control"
  | "proposal"
  | "agent-channel"
  | "build-control";

/** Methods that cannot write — never gated, and never declare `agentWrite`. */
export const SAFE_METHODS: ReadonlySet<string> = new Set([
  "GET",
  "HEAD",
  "OPTIONS",
]);

const REFUSED_STATUS = 403;

const refusedBody = z.object({
  reason: z.literal("agent-write-refused"),
  route: z.string(),
  message: z.string(),
});

/** The one sentence a refused agent reads (the failed request, a toast, the console). */
export function agentWriteRefusedMessage(route: string): string {
  return (
    `main is read-only for agent sessions: ${route} was refused before it ran. ` +
    `Reproduce on your own build (./equin build) and drive that instead.`
  );
}

/**
 * `403 { reason: "agent-write-refused", route, message }`. 403 sits below the
 * crash-report threshold (`reports/endpoint-errors` files 5xx and validation
 * 400s only), and `fetchEndpoint` recognises the body
 * (`isAgentWriteRefusal`) so no other collector files it either.
 */
export function agentWriteRefusedResponse(route: string): Response {
  return jsonResponse(
    {
      reason: "agent-write-refused",
      route,
      message: agentWriteRefusedMessage(route),
    } satisfies z.infer<typeof refusedBody>,
    { status: REFUSED_STATUS },
  );
}

/** Whether a response's status and parsed body are the agent-write refusal. */
export function isAgentWriteRefusal(status: number, body: unknown): boolean {
  return status === REFUSED_STATUS && refusedBody.safeParse(body).success;
}

/**
 * One write main would refuse once the main write gate enforces: an
 * owner-only write that no browser sent (`writeCallerOf` says `tool` or
 * `unknown`) on a route that declares no {@link AgentWrite}. Phase 1 of the
 * design (watch mode) refuses nothing for it — it only reports it, so every
 * legitimate caller the code reading missed shows up before enforcing.
 */
export interface MainWriteWatchEvent {
  readonly method: string;
  /** The declared route, e.g. `POST /api/config-orphans/discard`. */
  readonly route: string;
  /** The request's own path (the route with its params filled). */
  readonly path: string;
  readonly caller: "tool" | "unknown";
  /** The caller's User-Agent (`curl/8.7.1`, `Bun/1.3.2`), or null. */
  readonly userAgent: string | null;
  readonly at: Date;
}

/**
 * Where main's backend sends each {@link MainWriteWatchEvent}. A report sink:
 * one handler (`auth/privileged-access` records them, attached by the
 * framework through its `sinkHandlers`), and an event emitted before it
 * attaches is held and replayed. `emit` never throws, so watch mode can never
 * break the write it watches.
 */
export const mainWriteWatchSink = defineReportSink<MainWriteWatchEvent>(
  "infra/plugins/endpoints:mainWriteWatchSink",
);

/**
 * The gate for one endpoint, decided once at registration: `null` when it can
 * never act (a safe method, a declared `agentWrite`, a backend that is not
 * main's — so a worktree pays nothing per request), else the per-request test.
 * Per request, on main:
 *
 * - an agent-origin write (the agent browser) is refused, as before;
 * - an owner-only write no browser sent is REPORTED (watch mode, phase 1 of
 *   `research/2026-11-27-global-main-write-gate-privileged-access.md`) and
 *   runs. Routes open to visitors / the public / content are not the owner's,
 *   so they are never watched: their callers are not the user by design.
 *
 * The server reads the declaration, never a header a client stamps.
 */
export function agentWriteGate(endpoint: {
  route: string;
  method: string;
  agentWrite?: AgentWrite;
  agentReverted?: true;
  access?: EndpointAccess;
}): ((req: Request) => Response | null) | null {
  if (SAFE_METHODS.has(endpoint.method)) {
    if (endpoint.agentReverted !== undefined) {
      throw new Error(
        `implement(${endpoint.route}): agentReverted is only meaningful on a write (non-GET) endpoint`,
      );
    }
    if (endpoint.agentWrite !== undefined) {
      // Fail loudly at boot: a read cannot write, so the declaration is a
      // misunderstanding the reader of the contract would be misled by.
      throw new Error(
        `implement(${endpoint.route}): agentWrite is only meaningful on a write (non-GET) endpoint`,
      );
    }
    return null;
  }
  if (endpoint.agentWrite !== undefined || !isMain()) return null;
  const { route, method } = endpoint;
  const ownerOnly =
    endpoint.access === undefined || endpoint.access === "owner";
  return (req) => {
    if (originOf(req).kind === "agent") return agentWriteRefusedResponse(route);
    if (!ownerOnly) return null;
    const caller = writeCallerOf(req);
    if (caller !== "browser") {
      mainWriteWatchSink.emit({
        method,
        route,
        path: new URL(req.url, "http://localhost").pathname,
        caller,
        userAgent: req.headers.get("user-agent"),
        at: new Date(),
      });
    }
    return null;
  };
}
