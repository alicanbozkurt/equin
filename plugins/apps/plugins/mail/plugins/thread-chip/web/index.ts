import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { idChip } from "@plugins/active-data/plugins/id-chip/web";
import { threadIdKind } from "@plugins/apps/plugins/mail/plugins/provider/core";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { MAIL_THREAD_CHIP_SURFACES } from "../core";
import { useMailThreadPane, useMailThreadReferent } from "./internal/presenter";

export default {
  description:
    "Renders a bare `thread-<id>` (a mail thread) in a transcript as the generic id chip — the thread's subject — that opens it in Mail's reader pane, and presents the mail thread id kind to the id registry.",
  contributions: [
    ...idChip({
      presenter: {
        kind: threadIdKind,
        icon: symbol("mail"),
        useReferent: useMailThreadReferent,
        usePane: useMailThreadPane,
      },
      surfaces: MAIL_THREAD_CHIP_SURFACES,
    }),
  ],
} satisfies PluginDefinition;
