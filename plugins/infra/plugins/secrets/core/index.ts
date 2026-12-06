export type {
  SecretRef,
  SecretMetadata,
  SecretNamespace,
  SecretScope,
  SecretWorktreeAccess,
  SecretWrite,
} from "./internal/types";
export {
  SECRET_HISTORY_LIMIT,
  SECRET_WORKTREE_ACCESS_KINDS,
  SecretWriteSchema,
} from "./internal/types";
export {
  defineSecretNamespace,
  SECRETS_CALLER_HEADER,
} from "./internal/namespaces";
export {
  SecretsError,
  SecretsMainOfflineError,
  SecretsKeychainLockedError,
  SecretsRefusedError,
} from "./internal/errors";
export {
  secretsGet,
  secretsSet,
  secretsDelete,
  secretsHas,
  secretsMeta,
  secretsList,
} from "./endpoints";
