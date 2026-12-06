import type {
  SecretNamespace,
  SecretScope,
  SecretWorktreeAccess,
} from "./types";

const NAMESPACE_ID_RE = /^[a-z][a-z0-9-]*$/;

/** Every namespace this process declared, by id — so one id cannot carry two scopes or two worktree accesses. */
const declared = new Map<
  string,
  { scope: SecretScope; worktrees: SecretWorktreeAccess["kind"] }
>();

/**
 * Declare a secrets namespace: the scope its values have (see
 * {@link SecretScope}) and what a caller that is not main gets of main's values
 * (see {@link SecretWorktreeAccess}). Declared once, by the plugin owning it;
 * every `SecretRef` names the result, so both travel with every request and
 * are never chosen per call.
 *
 * Idempotent for the same declaration (two halves of one plugin may each
 * declare it); a second declaration with ANOTHER scope or worktree access
 * throws — one namespace would be handed out two ways.
 */
export function defineSecretNamespace(
  id: string,
  opts: { scope: SecretScope; worktrees: SecretWorktreeAccess },
): SecretNamespace {
  if (!NAMESPACE_ID_RE.test(id)) {
    throw new Error(
      `[secrets] namespace id "${id}" must be lowercase-hyphen (${NAMESPACE_ID_RE}).`,
    );
  }
  if (opts.worktrees.why.trim() === "") {
    throw new Error(
      `[secrets] namespace "${id}" must say why its worktree access is "${opts.worktrees.kind}" — a refusal quotes it.`,
    );
  }
  const prior = declared.get(id);
  if (prior !== undefined && prior.scope !== opts.scope) {
    throw new Error(
      `[secrets] namespace "${id}" is declared both "${prior.scope}" and "${opts.scope}" — one namespace has one scope.`,
    );
  }
  if (prior !== undefined && prior.worktrees !== opts.worktrees.kind) {
    throw new Error(
      `[secrets] namespace "${id}" is declared both worktree access "${prior.worktrees}" and "${opts.worktrees.kind}" — one namespace is handed out one way.`,
    );
  }
  declared.set(id, { scope: opts.scope, worktrees: opts.worktrees.kind });
  return {
    id,
    scope: opts.scope,
    worktrees: opts.worktrees,
  } as SecretNamespace;
}

/**
 * The request header a backend stamps with its own namespace on every call to
 * central's store. The caller's own claim — an accident guard against our own
 * code writing another instance's secrets, not authentication.
 */
export const SECRETS_CALLER_HEADER = "x-equin-secrets-caller";
