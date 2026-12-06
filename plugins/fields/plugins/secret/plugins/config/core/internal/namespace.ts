import { defineSecretNamespace } from "@plugins/infra/plugins/secrets/core";

/**
 * The secrets namespace every secret config field's value lives in, keyed
 * `<descriptor name>.<field key>` (`google.clientSecret`). Machine-scoped: a
 * config field's API key is the user's, one value for every namespace.
 */
export const CONFIG_FIELD_SECRETS = defineSecretNamespace("config-fields", {
  scope: "machine",
  // The config fields declared secret: OAuth client secrets (Google, Notion)
  // and the Apple signing certificate and App Store Connect key — what mints
  // the user's tokens and signs as them. Central reads the OAuth ones itself.
  worktrees: {
    kind: "main-only",
    why: "the secret config fields — OAuth client secrets and the Apple signing and App Store Connect keys",
  },
});
