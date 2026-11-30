import type { ServerPluginDefinition } from "@plugins/framework/plugins/server-core/core";
import { idChipServer } from "@plugins/active-data/plugins/id-chip/server";
import { threadIdKind } from "@plugins/apps/plugins/mail/plugins/provider/core";
import { mailCache } from "@plugins/apps/plugins/mail/plugins/cache/server";
import { MAIL_THREAD_CHIP_SURFACES } from "../core";

export default {
  description:
    "The mail thread id chip's server half (idChipServer): resolves a `thread-<id>` to its subject — the cached summary, else the provider's — for the id registry and for model-read text.",
  contributions: [
    ...idChipServer({
      kind: threadIdKind,
      surfaces: MAIL_THREAD_CHIP_SURFACES,
      resolve: async (id) => {
        const subject = await mailCache.threadSubject(threadIdKind.key(id));
        return subject === null
          ? { found: false }
          : { found: true, title: subject === "" ? "(no subject)" : subject };
      },
    }),
  ],
} satisfies ServerPluginDefinition;
