import { eq } from "drizzle-orm";
import { db } from "@plugins/database/server";
import { serveValue } from "@plugins/network/plugins/live/server";
import { sshRun } from "@plugins/infra/plugins/ssh/server";
import { _deployDeployments } from "@plugins/apps/plugins/deploy/plugins/deployments/server";
import { deploymentIdKind } from "@plugins/apps/plugins/deploy/plugins/deployments/core";
import { _deployServers } from "@plugins/apps/plugins/deploy/plugins/servers/server";
import { deployServerIdKind } from "@plugins/apps/plugins/deploy/plugins/servers/core";
import { serverHealth } from "@plugins/apps/plugins/deploy/plugins/health/server";
import {
  INSPECT_ACCOUNT,
  INSPECT_LIMITS,
  encodeInspectRequest,
  splitInspectStderr,
} from "@plugins/apps/plugins/deploy/plugins/box-access/core";
import { readInspectKey } from "@plugins/apps/plugins/deploy/plugins/box-access/server";
import {
  standInServerIds,
  withBoxSshSession,
} from "@plugins/apps/plugins/deploy/plugins/host-query/server";
import {
  AGENT_ACCESS_TAB_ATTRIBUTION,
  AUDIT_COMMAND_MAX,
  AUDIT_ENTRY_LIMIT,
  AUDIT_JOURNAL_COMMAND,
  AuditParseError,
  agentAccessAudit,
  parseAuditJournal,
  type AgentAccessAudit,
} from "../../core";

type Unreadable = Extract<AgentAccessAudit, { kind: "unreadable" }>;
const unreadable = (
  reason: Unreadable["reason"],
  message: string,
  sshFailure: Unreadable["sshFailure"] = null,
): Unreadable => ({ kind: "unreadable", reason, sshFailure, message });

/**
 * Read a deployment's box audit back from the box itself, as the account it
 * audits (`equin-inspect`, with the server's inspect key — never the deploy
 * key, design §5). The read is itself one audited command, attributed to
 * {@link AGENT_ACCESS_TAB_ATTRIBUTION}. Every state the user fixes elsewhere
 * (no key yet, an unverified server, SSH down) is a typed `unreadable` answer.
 */
export async function readAgentAccessAudit(
  deploymentId: string,
): Promise<AgentAccessAudit> {
  const [deployment] = await db
    .select({ serverId: _deployDeployments.serverId })
    .from(_deployDeployments)
    .where(eq(_deployDeployments.id, deploymentIdKind.key(deploymentId)));
  if (!deployment) {
    return unreadable("deployment-missing", `No deployment ${deploymentId}.`);
  }
  const [server] = await db
    .select()
    .from(_deployServers)
    .where(eq(_deployServers.id, deployServerIdKind.key(deployment.serverId)));
  if (!server) {
    return unreadable(
      "server-missing",
      `The deployment names server ${deployment.serverId}, which is not registered.`,
    );
  }
  if ((await standInServerIds()).has(deployment.serverId)) {
    return unreadable(
      "stand-in",
      `Server "${server.name}" stands in for this instance (a demo): it has no ${INSPECT_ACCOUNT} account to read.`,
    );
  }
  // Same rule as deploy and `./equin box`: connect only to the pinned host key.
  const health = await serverHealth.get(deployment.serverId);
  if (health?.hostKeyLine == null) {
    return unreadable(
      "host-unpinned",
      `Server "${server.name}" has no pinned SSH host key yet — run "Verify connection" on it.`,
    );
  }
  const knownHostsLine = health.hostKeyLine;
  const key = await readInspectKey(deployment.serverId);
  if (key.kind === "missing") {
    return unreadable(
      "no-inspect-key",
      `Server "${server.name}" has no inspect key yet: the next deploy of a site on it mints and installs it.`,
    );
  }

  const result = await withBoxSshSession(() =>
    sshRun(
      {
        host: server.host,
        port: server.port,
        user: INSPECT_ACCOUNT,
        privateKey: key.privateKey,
        hostKey: { mode: "pinned", knownHostsLine },
        // The box kills the command at its own limit; this only bounds a hang.
        timeoutMs: (INSPECT_LIMITS.timeoutSec + 30) * 1000,
      },
      [
        encodeInspectRequest({
          conversationId: AGENT_ACCESS_TAB_ATTRIBUTION,
          command: AUDIT_JOURNAL_COMMAND,
        }),
      ],
    ),
  );
  if (!result.ok) {
    return unreadable(
      "ssh-failed",
      result.kind === "auth"
        ? `${INSPECT_ACCOUNT} on "${server.name}" does not accept the inspect key yet: the next deploy installs it.`
        : `SSH to "${server.name}" as ${INSPECT_ACCOUNT} failed: ${result.message}`,
      result.kind,
    );
  }
  const split = splitInspectStderr(result.stderr);
  if (split.exitCode === null) {
    return unreadable(
      "no-exit-trailer",
      `The box answered without its exit trailer, so the read may not have run: ${result.stderr.slice(0, 500)}`,
    );
  }
  if (split.exitCode !== 0) {
    return unreadable(
      "journal-failed",
      `journalctl exited ${split.exitCode} on the box: ${split.stderr.slice(0, 500)}`,
    );
  }
  let parsed: ReturnType<typeof parseAuditJournal>;
  try {
    parsed = parseAuditJournal(result.stdout);
  } catch (err) {
    if (err instanceof AuditParseError) {
      return unreadable("journal-failed", err.message);
    }
    throw err;
  }
  return {
    kind: "read",
    serverName: server.name,
    readAtMs: Date.now(),
    // At most one command per entry, so the cap never cuts; asserted by the schema.
    commands: parsed.commands.slice(0, AUDIT_COMMAND_MAX),
    windowFull: parsed.entryCount >= AUDIT_ENTRY_LIMIT,
    skippedEntries: parsed.skippedEntries,
    oldestAtMs: parsed.oldestAtMs,
  };
}

export const agentAccessAuditServed = serveValue(agentAccessAudit, {
  source: "external",
  changes: {
    snapshot: {
      reason:
        "the box's journal is the record and sends no change signal to this computer; read over SSH when the tab opens and on its Refresh",
    },
  },
  loader: ({ deploymentId }) => readAgentAccessAudit(deploymentId),
});
