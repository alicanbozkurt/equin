import type { MachinePluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { authScopesGranted, authServiceEnabled } from "@plugins/auth/server";
import { Trigger } from "@plugins/infra/plugins/events/server";
import { wantMailAvatars } from "../core";
import { mailAvatarsResolveJob } from "./internal/resolve";
import { mailAvatarsSyncContactsJob } from "./internal/sync";
import { PEOPLE_SERVICE } from "./internal/people";
import { handleWantMailAvatars, resumeWanted } from "./internal/want";

export default {
  description:
    "Mail's sender pictures, desktop half: POST /api/mail/avatars/want (the addresses Mail draws with no row yet, recorded as wanted), the mail.avatars.sync-contacts job (daily on main, on the first want, and on every Google grant made from a tab of this server (auth.scopesGranted): the People API's contacts and other contacts read for each address's own photo — Google's lettered default is none; no consent for the contacts scopes is recorded and skipped; the People API turned off in the OAuth client's project is told to auth central for the Accounts health row, recorded and skipped, never retried, and re-checked when the user says they turned it on (auth.serviceEnabled)) and the mail.avatars.resolve drain (each wanted address: its contact's photo at 96 px, fetched only when its URL moved, else its domain's BIMI logo — the default._bimi TXT record over DNS-over-HTTPS, its SVG fetched SSRF-guarded, ≤ 64 KB, refused unless a safe SVG Tiny PS, each domain re-read after 30 days — else none), each picture stored as an attachment. A People photo always wins over a logo. At boot, addresses left wanted are started again.",
  register: [mailAvatarsSyncContactsJob, mailAvatarsResolveJob],
  contributions: [
    // A Google grant made from a tab of this server re-syncs at once: the
    // job re-asks central for its token, so a grant without the contacts
    // scopes is a no-op run.
    Trigger({
      on: authScopesGranted.where({ providerId: "google" }),
      do: mailAvatarsSyncContactsJob,
      with: {},
      oneShot: false,
    }),
    // The user says they turned the People API on (the Accounts row's Check
    // again): re-sync, which clears the record or finds it still off.
    Trigger({
      on: authServiceEnabled.where({
        providerId: "google",
        service: PEOPLE_SERVICE,
      }),
      do: mailAvatarsSyncContactsJob,
      with: {},
      oneShot: false,
    }),
  ],
  httpRoutes: {
    [wantMailAvatars.route]: handleWantMailAvatars,
  },
  onReady: resumeWanted,
} satisfies MachinePluginDefinition;
