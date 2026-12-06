import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { authRefreshFailedKind } from "./internal/refresh-failed-kind";
import { authScopesLostKind } from "./internal/scopes-lost-kind";
import { scopesGranted, serviceEnabled } from "@plugins/auth/core";
import { handleScopesGranted } from "./internal/scopes-granted";
import { handleServiceEnabled } from "./internal/service-enabled";
import {
  authScopesGranted,
  authServiceEnabled,
} from "./internal/tables-events";

export {
  getTokenFromCentral,
  AuthCentralOfflineError,
} from "./internal/get-token";
export type {
  GetAccessTokenArgs,
  TokenResponse,
  TokenSuccess,
  TokenNeedsConsent,
  TokenFailure,
} from "@plugins/auth/core";
export {
  authScopesGranted,
  _authScopesGrantedTriggers,
  authServiceEnabled,
  _authServiceEnabledTriggers,
} from "./internal/tables-events";
export type {
  AuthScopesGrantedPayload,
  AuthServiceEnabledPayload,
} from "./internal/tables-events";
export {
  reportServiceDisabled,
  reportServiceAnswered,
} from "./internal/service-state";
export type { DisabledService } from "@plugins/auth/core";

export default {
  description:
    "Worktree-side auth helpers. Provides getTokenFromCentral() for worktree plugins that need OAuth tokens. Registers the auth-refresh-failed report kind central's token refresh files through the report outbox: a refused grant at once, a transient failure once it has lasted 30 min of awake time. Registers the auth-scopes-lost report kind central files when a connect or refresh leaves an account with fewer permissions than it held. Declares the auth.scopesGranted trigger event (filterable by providerId), emitted by POST /api/auth/scopes-granted when a tab this server serves finishes a successful connect, so a consumer waiting on a scope binds a job to it and runs at once. Provider APIs turned off where an account's credentials live (Google: SERVICE_DISABLED): reportServiceDisabled / reportServiceAnswered tell central, which records them on the account for the Accounts health row; the auth.serviceEnabled trigger event (filterable by providerId and service), emitted by POST /api/auth/service-enabled when the user says they turned one on, re-runs the consumer that found it off.",
  contributions: [authRefreshFailedKind, authScopesLostKind],
  httpRoutes: {
    [scopesGranted.route]: handleScopesGranted,
    [serviceEnabled.route]: handleServiceEnabled,
  },
  register: [authScopesGranted, authServiceEnabled],
} satisfies ServerPluginDefinition;
