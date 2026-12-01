import { useLive } from "@plugins/network/plugins/live/web";
import type { EmailHopStatus } from "@plugins/apps/plugins/mail/plugins/health/core";
import { mailAccountStatus } from "../../core";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import { mailHealth } from "./status-view";
import { mailAppHop } from "./mail-app-hop";

/** The Mail app's step of the Email row: the pushed account status. */
export function useMailAppHop(): EmailHopStatus {
  const fmt = useDateFormatter();
  const read = useLive(mailAccountStatus);
  const address =
    read.status === "ready" && read.data.kind !== "none"
      ? read.data.address
      : null;
  return mailAppHop(mailHealth(read, fmt), address);
}
