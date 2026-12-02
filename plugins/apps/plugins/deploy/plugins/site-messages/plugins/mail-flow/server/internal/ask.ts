import { desc, max } from "drizzle-orm";
import { hostOnlyWriteOverSsh } from "@plugins/apps/plugins/deploy/plugins/host-query/server";
import {
  askMailCheckEndpoint,
  MailCheckAskAnswerSchema,
} from "@plugins/apps/plugins/deploy/plugins/site-messages/plugins/intake/core";
import { CONTACT_EMAIL } from "@plugins/apps/plugins/website/plugins/shell/core";
import {
  ASK_DEPLOYMENTS_MAX,
  type CheckSiteMailAnswer,
  type SiteCheckAnswer,
} from "../../core";
import type { Exec } from "./store";
import { siteMailCheckAsks, siteMailFlowSends } from "./tables";

/** The deployments known to send mail here: the ones a send was learned from. */
export async function sendingDeployments(tx: Exec): Promise<string[]> {
  const rows = await tx
    .select({
      deploymentId: siteMailFlowSends.deploymentId,
      newest: max(siteMailFlowSends.createdAt),
    })
    .from(siteMailFlowSends)
    .groupBy(siteMailFlowSends.deploymentId)
    .orderBy(desc(max(siteMailFlowSends.createdAt)))
    .limit(ASK_DEPLOYMENTS_MAX);
  return rows.map((r) => r.deploymentId);
}

/** Record that a box accepted an ask, so the row waits for its check. */
export async function recordAsk(
  tx: Exec,
  ask: { askedAt: Date; deploymentId: string; boxAt: Date },
): Promise<void> {
  const domain = CONTACT_EMAIL.slice(
    CONTACT_EMAIL.indexOf("@") + 1,
  ).toLowerCase();
  await tx
    .insert(siteMailCheckAsks)
    .values({ domain, ...ask })
    .onConflictDoUpdate({ target: siteMailCheckAsks.domain, set: ask });
}

const ASK_PATH = askMailCheckEndpoint.route.split(" ")[1]!;

/** Ask one deployment's box for a mail check now, over SSH. */
async function askBox(deploymentId: string): Promise<SiteCheckAnswer> {
  const answer = await hostOnlyWriteOverSsh(
    deploymentId,
    ASK_PATH,
    undefined,
    MailCheckAskAnswerSchema,
  );
  return answer.kind === "answer" ? answer.value : answer;
}

/**
 * Ask every sending deployment's box for a mail check now. The ask is
 * recorded only when a box accepted it: a refused or failed one leaves the
 * row as it was, and the answer says why. With several boxes accepting, the
 * row waits on the first (they all mail the one address: one path).
 */
export async function askMailChecks(
  tx: Exec,
  ask: (deploymentId: string) => Promise<SiteCheckAnswer> = askBox,
  now: () => Date = () => new Date(),
): Promise<CheckSiteMailAnswer> {
  const ids = await sendingDeployments(tx);
  if (ids.length === 0) return { kind: "no-site" };
  const askedAt = now();
  const sites = await Promise.all(
    ids.map(async (deploymentId) => ({
      deploymentId,
      answer: await ask(deploymentId),
    })),
  );
  for (const { deploymentId, answer } of sites) {
    if (answer.kind !== "started") continue;
    await recordAsk(tx, {
      askedAt,
      deploymentId,
      boxAt: new Date(answer.at),
    });
    break;
  }
  return { kind: "asked", sites };
}
