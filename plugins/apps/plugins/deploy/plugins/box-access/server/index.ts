import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";

export { ensureInspectPublicKey, readInspectKey } from "./internal/inspect-key";

export default {
  description:
    "Each server's inspect key (the agents' tier-1 credential, a machine-scoped secret): readInspectKey(serverId) answers set or missing; ensureInspectPublicKey(serverId) mints the pair on first use and answers its authorized_keys line — converge's call, the only writer.",
} satisfies ServerPluginDefinition;
