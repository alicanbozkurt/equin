import { useLive } from "@plugins/network/plugins/live/web";
import { ResourceError } from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  paneTarget,
  type PaneTarget,
} from "@plugins/primitives/plugins/pane/web";
import type { IdReferentState } from "@plugins/ids/web";
import { threadIdKind } from "@plugins/apps/plugins/mail/plugins/provider/core";
import {
  mailThread,
  type MailThreadRefusal,
} from "@plugins/apps/plugins/mail/plugins/reader/core";
import { mailThreadPane } from "@plugins/apps/plugins/mail/plugins/threads/web";

/** A thread's chip title — its subject — from the reader's own read of it. */
export function useMailThreadReferent(id: string): IdReferentState {
  const read = useLive(mailThread, { id: threadIdKind.key(id) });
  switch (read.status) {
    case "loading":
      return { status: "loading" };
    case "error": {
      const code =
        read.error instanceof ResourceError
          ? (read.error.code as MailThreadRefusal | null)
          : null;
      return code === "gone"
        ? { status: "missing" }
        : { status: "failed", error: read.error };
    }
    case "ready":
      return {
        status: "found",
        title: read.data.subject === "" ? "(no subject)" : read.data.subject,
      };
  }
}

/** The thread in Mail's reader pane (its Expand opens it in Mail). */
export function useMailThreadPane(id: string): PaneTarget {
  return paneTarget(mailThreadPane, { threadId: id });
}
