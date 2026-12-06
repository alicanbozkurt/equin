import { text } from "drizzle-orm/pg-core";
import { defineTriggerEvent } from "@plugins/infra/plugins/events/server";

export interface AuthScopesGrantedPayload {
  providerId: string;
  /** The scopes the account holds after the grant (what the provider returned). */
  scopes: string[];
  [key: string]: unknown;
}

// Emitted on THIS server when a tab it serves finishes a successful connect
// (auth/web `startConnectFlow` → POST /api/auth/scopes-granted). Central has no
// path into a worktree's database, so a grant made from a worktree's tab
// reaches that worktree only — main's consumers catch up on their next run
// (auth CLAUDE.md, "A grant is an event"). A consumer waiting on a scope binds
// one of its jobs to it; filterable by providerId.
export const { event: authScopesGranted, table: _authScopesGrantedTriggers } =
  defineTriggerEvent<AuthScopesGrantedPayload>({
    name: "auth.scopesGranted",
    filters: {
      providerId: text("provider_id"),
    },
  });
