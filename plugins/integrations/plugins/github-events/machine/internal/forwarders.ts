import { randomBytes } from "node:crypto";
import { endpointPath } from "@plugins/infra/plugins/endpoints/server";
import { servedGatewayPort } from "@plugins/infra/plugins/launcher/plugins/gateway-port/core";
import { namespaceUrl } from "@plugins/infra/plugins/namespace/core";
import { runtimeNamespace } from "@plugins/infra/plugins/runtime-identity/core";
import {
  defineDaemon,
  type DaemonInstance,
  type DaemonTransition,
} from "@plugins/infra/plugins/spawn/plugins/daemon/server";
import {
  githubDeliveryEndpoint,
  type ForwarderState,
  type ForwarderStatus,
  type GitHubEventsStatus,
} from "../../core";
import { FORWARDED_EVENTS } from "./events";
import { reportServerError } from "@plugins/framework/plugins/server-core/core";
import { crashFieldsOf } from "@plugins/packages/plugins/error-subject/core";
import {
  FORWARDER_READY_LINE,
  forwardArgv,
  pingForwarderHook,
  type GhTools,
} from "./gh";
import { hookIdOf, type ForwarderHook } from "./refusal";
import { signatureMatches } from "./signature";

/**
 * One `gh webhook forward --repo=<repo>` per watched repo: GitHub creates a
 * temporary hook on the repo and streams its deliveries to the forwarder over
 * a WebSocket, which posts each to main's delivery endpoint — nothing has to
 * be reachable from the internet. Main only, on the publisher (the plugin's
 * `onReady` decides).
 */
export const forwarderDaemon = defineDaemon({
  name: "github-events.forwarder",
  description:
    "`gh webhook forward` per watched GitHub repo: streams its workflow_run / workflow_job / release deliveries to main's /api/github-events/deliveries, signed with a secret minted per start. Main only, on the checkout that publishes releases.",
  startedBy: "boot",
  where: "main",
  restart: { kind: "backoff", healthy: "survival" },
});

interface Forwarder {
  /** The secret of the current start; `null` before the first spawn. */
  secret: string | null;
  status: ForwarderStatus;
  /** The forwarder's last stderr line — what a death is explained with. */
  lastLine: string | null;
  /**
   * The current start's hook on GitHub, as its ping or a delivery it signed
   * named it; `null` until then. A refused delivery is told apart by it
   * (`./refusal`).
   */
  hookId: string | null;
}

type Setup =
  | { kind: "off" }
  | { kind: "not-set-up"; reason: string; fix: string | null }
  | { kind: "on" };

let setup: Setup = { kind: "off" };
const forwarders = new Map<string, Forwarder>();
const instances = new Map<string, DaemonInstance>();
const listeners = new Set<() => void>();

/** Call `fn` whenever the status changes. Returns the unsubscribe. */
export function onForwarderStatus(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function changed(): void {
  for (const fn of listeners) fn();
}

/** The status the health row reads. */
export function forwarderStatus(): GitHubEventsStatus {
  if (setup.kind !== "on") return setup;
  return {
    kind: "on",
    forwarders: [...forwarders.values()].map((f) => f.status),
  };
}

/** One repo's forwarder status, `null` when no forwarder runs for it. */
export function forwarderStatusOf(repo: string): ForwarderStatus | null {
  return forwarders.get(repo)?.status ?? null;
}

/** This backend runs no forwarder (not the publisher). */
export function markForwardersOff(): void {
  setup = { kind: "off" };
  changed();
}

/** The publisher cannot run forwarders: say why. */
export function markNotSetUp(reason: string, fix: string | null): void {
  setup = { kind: "not-set-up", reason, fix };
  changed();
}

function setState(
  repo: string,
  state: ForwarderState,
  detail: string | null,
): void {
  const f = forwarders.get(repo);
  if (f === undefined) return;
  f.status = { repo, state, detail, since: new Date().toISOString() };
  changed();
}

/** GitHub pinged `repo`'s forwarder: it is connected. */
export function markConnected(repo: string): void {
  setState(repo, "connected", null);
}

/**
 * A delivery signed by `repo`'s current forwarder arrived: whatever its
 * event, deliveries flow, so the forwarder is connected. Answers whether
 * that is news (it was not `connected` yet) — the caller then owes the
 * catch-up a ping would have.
 */
export function markDelivered(repo: string): boolean {
  if (forwarders.get(repo)?.status.state === "connected") return false;
  markConnected(repo);
  return true;
}

function onTransition(repo: string, t: DaemonTransition): void {
  const f = forwarders.get(repo);
  if (f === undefined) return;
  switch (t.state) {
    case "starting":
      setState(repo, "connecting", null);
      return;
    case "running":
      // Running is not connected: GitHub's ping says that.
      return;
    case "respawning":
      setState(repo, "reconnecting", f.lastLine ?? t.lastError);
      return;
    case "gave-up":
    case "exited":
      setState(repo, "failed", f.lastLine ?? t.lastError);
      return;
    case "stopped":
      return;
  }
}

/** The address main's backend receives deliveries on, through the gateway. */
function deliveryUrl(): string {
  return namespaceUrl(
    runtimeNamespace(),
    endpointPath(githubDeliveryEndpoint, {}),
    servedGatewayPort(),
  );
}

/** Start one forwarder per repo (idempotent per repo). */
export function startForwarders(
  tools: GhTools,
  repos: readonly string[],
): void {
  setup = { kind: "on" };
  const url = deliveryUrl();
  for (const repo of repos) {
    if (forwarders.has(repo)) continue;
    const forwarder: Forwarder = {
      secret: null,
      status: {
        repo,
        state: "connecting",
        detail: null,
        since: new Date().toISOString(),
      },
      lastLine: null,
      hookId: null,
    };
    forwarders.set(repo, forwarder);
    const instance = forwarderDaemon.spawnProcess({
      instance: repo,
      // Read at every spawn: each start signs with a secret of its own, so a
      // delivery from a forwarder that is gone no longer verifies.
      argv: () => {
        forwarder.secret = randomBytes(32).toString("hex");
        forwarder.lastLine = null;
        forwarder.hookId = null;
        return forwardArgv({
          tools,
          repo,
          url,
          secret: forwarder.secret,
          events: FORWARDED_EVENTS,
        });
      },
      onStderrLine: (line) => {
        const text = line.trim();
        if (text !== "") forwarder.lastLine = text;
        // Its socket is open: ask for the ping the hook's creation may have
        // sent before anyone listened (`pingForwarderHook`).
        if (text !== FORWARDER_READY_LINE) return;
        const secret = forwarder.secret;
        void pingForwarderHook(tools.gh, repo).then(
          (hookId) => {
            // Still this start's: a respawn mints a new secret first.
            if (forwarder.secret === secret) forwarder.hookId = hookId;
          },
          (err: unknown) =>
            reportServerError({
              message: `[github-events] asking GitHub to ping ${repo}'s forwarder hook failed (it stays connecting until a delivery arrives): ${err instanceof Error ? err.message : String(err)}`,
              ...crashFieldsOf(err, `github-events:ping:${repo}`),
            }),
        );
      },
      onState: (t) => onTransition(repo, t),
    });
    instances.set(repo, instance);
  }
  changed();
}

/** Stop every forwarder: SIGTERM, so each deletes its hook on GitHub. */
export async function stopForwarders(): Promise<void> {
  const running = [...instances.values()];
  instances.clear();
  forwarders.clear();
  await Promise.all(running.map((i) => i.stop()));
  setup = { kind: "off" };
  changed();
}

/**
 * A delivery `repo`'s current forwarder signed came from hook `hookId`
 * (its `X-GitHub-Hook-ID`): that is the current start's hook.
 */
export function markHook(repo: string, header: string | null): void {
  const f = forwarders.get(repo);
  const hookId = hookIdOf(header);
  if (f !== undefined && hookId !== null) f.hookId = hookId;
}

/** Every running forwarder's repo and current hook, for a refusal to name. */
export function forwarderHooks(): ForwarderHook[] {
  return [...forwarders].map(([repo, f]) => ({ repo, hookId: f.hookId }));
}

/**
 * The repo whose forwarder signed `body`: the one whose current secret
 * verifies `header`. `null` when none does — not ours, or from a start that
 * is gone.
 */
export function repoSigning(
  body: Uint8Array,
  header: string | null,
): string | null {
  for (const [repo, f] of forwarders) {
    if (f.secret !== null && signatureMatches(f.secret, body, header))
      return repo;
  }
  return null;
}
