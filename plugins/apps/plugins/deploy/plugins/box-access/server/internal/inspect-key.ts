import { getSecret, setSecret } from "@plugins/infra/plugins/secrets/server";
import {
  derivePublicKey,
  generateEd25519Keypair,
} from "@plugins/apps/plugins/deploy/plugins/servers/server";
import { INSPECT_KEY_NAMESPACE } from "../../core";

/**
 * A server's inspect key (the agents' tier-1 credential), as a discriminated
 * result: `missing` until a converge of one of the server's sites minted and
 * installed it. Callers provide the `SecretStore` host service themselves (a
 * CLI process boots no graph).
 */
export async function readInspectKey(
  serverId: string,
): Promise<{ kind: "set"; privateKey: string } | { kind: "missing" }> {
  const privateKey = await getSecret({
    namespace: INSPECT_KEY_NAMESPACE,
    key: serverId,
  });
  return privateKey ? { kind: "set", privateKey } : { kind: "missing" };
}

/**
 * The inspect key's public line for converge to install, minting the pair on
 * first use. Only converge calls it, so two writers never race: every other
 * reader (`./equin box`) reads with {@link readInspectKey} and refuses on
 * `missing`.
 */
export async function ensureInspectPublicKey(
  serverId: string,
): Promise<string> {
  const ref = { namespace: INSPECT_KEY_NAMESPACE, key: serverId };
  const comment = `equin-inspect-${serverId}`;
  const existing = await getSecret(ref);
  if (existing) return derivePublicKey(existing, comment);
  const pair = await generateEd25519Keypair(comment);
  await setSecret(ref, pair.privateKey);
  return pair.publicKey;
}
