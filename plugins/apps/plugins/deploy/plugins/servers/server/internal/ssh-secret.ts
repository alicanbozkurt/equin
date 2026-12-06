import { getSecret } from "@plugins/infra/plugins/secrets/server";
import { defineSecretNamespace } from "@plugins/infra/plugins/secrets/core";

/**
 * The secrets namespace holding each server's SSH private key, keyed by server
 * id. Declared once here, beside the accessor, so no site in this plugin spells
 * the string a second time.
 */
export const SSH_SECRET_NAMESPACE = defineSecretNamespace("deploy-ssh", {
  scope: "instance",
  worktrees: {
    kind: "main-only",
    why: "each server's deploy SSH key (root on the box; agents read it through `./equin box`, which uses the inspect key)",
  },
});

/**
 * The server's SSH private key, as a discriminated result.
 *
 * `deploy-ssh` is this plugin's own secret namespace, and it stays that way: a
 * consumer that needs the key (the health probe) asks `servers` for it through
 * this named dependency instead of reaching into the namespace by string. An
 * absent key is a legitimate state (a server registered but not yet keyed), so
 * it is a discriminated `{ configured: false }` — never an absorbable
 * empty-string/null the caller could hand to an ssh client.
 *
 * Only main is handed main's keys (`main-only`): from any other checkout a key
 * main stored throws `SecretsRefusedError`, central's message naming why. A
 * key the checkout stored itself (its own overlay) it reads back.
 */
export async function getServerSshPrivateKey(
  id: string,
): Promise<{ configured: true; privateKey: string } | { configured: false }> {
  const privateKey = await getSecret({
    namespace: SSH_SECRET_NAMESPACE,
    key: id,
  });
  return privateKey ? { configured: true, privateKey } : { configured: false };
}
