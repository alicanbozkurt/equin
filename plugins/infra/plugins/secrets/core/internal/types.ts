import { z } from "zod";
import { cappedList } from "@plugins/packages/plugins/list-bound/core";
import { isNamespace } from "@plugins/infra/plugins/namespace/core";

/**
 * Who a secret's value belongs to — declared once, at the namespace's
 * definition, never per call:
 *
 * - `machine`  — the user's: one value for every namespace on this computer
 *   (an OAuth token, a Claude account, a config field's API key). Sign in
 *   once, every worktree works.
 * - `instance` — the instance writing it, like its DB rows (what main deploys:
 *   deploy credentials). Main's value is the base layer; every other namespace
 *   reads through its own overlay and writes only there.
 */
export type SecretScope = "machine" | "instance";
export const SECRET_SCOPES = [
  "machine",
  "instance",
] as const satisfies readonly SecretScope[];

/**
 * What a caller that is not main (an agent worktree's backend, a composition,
 * a CLI or process that names no namespace) gets of main's values — declared
 * once, at the namespace's definition, so every namespace decides (a new one
 * that does not is a tsc error):
 *
 * - `readable`  — it reads main's value. Only for what cannot act on the
 *   outside world, or whose power is bounded elsewhere (the box's read-only
 *   inspect key). A write to a `machine` namespace is still main's only: it
 *   would replace the value every checkout reads.
 * - `main-only` — main's value is never handed to it: a read of a value only
 *   main's layer holds is refused, naming `why`. An `instance` namespace keeps
 *   the caller's own overlay (what it set itself it reads back); a `machine`
 *   namespace has no layer of its own, so its writes are refused too.
 *
 * `why` says what the value is, in words a refusal can quote.
 */
export type SecretWorktreeAccess =
  { kind: "readable"; why: string } | { kind: "main-only"; why: string };
export const SECRET_WORKTREE_ACCESS_KINDS = [
  "readable",
  "main-only",
] as const satisfies readonly SecretWorktreeAccess["kind"][];

declare const SECRET_NAMESPACE_BRAND: unique symbol;

/**
 * A declared secrets namespace: its id, its scope and what non-main callers
 * get of it. Minted only by `defineSecretNamespace`, so a `SecretRef` naming an
 * undeclared namespace — or one whose scope or worktree access nobody chose —
 * does not compile.
 */
export interface SecretNamespace {
  readonly id: string;
  readonly scope: SecretScope;
  readonly worktrees: SecretWorktreeAccess;
  readonly [SECRET_NAMESPACE_BRAND]: true;
}

export interface SecretRef {
  namespace: SecretNamespace;
  key: string;
}

/** The most recent writes an entry remembers. */
export const SECRET_HISTORY_LIMIT = 20;

/**
 * One write to an entry: when, what, by which caller namespace (`null`: a
 * caller that declared none — central's own in-process callers, a CLI), and
 * whether the value differs from the one it replaced. Never a value or a digest.
 */
export const SecretWriteSchema = z.object({
  at: z.number(),
  op: z.enum(["set", "delete"]),
  /** The writer's namespace, validated here so a reader can treat it as one. */
  by: z.string().refine(isNamespace, { message: "not a namespace" }).nullable(),
  changed: z.boolean(),
});
export type SecretWrite = z.infer<typeof SecretWriteSchema>;

export const SecretMetadataSchema = z.object({
  set: z.boolean(),
  updatedAt: z.number().optional(),
  /**
   * Oldest first, the last {@link SECRET_HISTORY_LIMIT} writes. Defaulted: a
   * central built before history existed answers without it.
   */
  history: cappedList(SecretWriteSchema, { max: SECRET_HISTORY_LIMIT }).default(
    [],
  ),
});
/** `{ set, updatedAt?, history }` — never the value. */
export type SecretMetadata = z.infer<typeof SecretMetadataSchema>;
