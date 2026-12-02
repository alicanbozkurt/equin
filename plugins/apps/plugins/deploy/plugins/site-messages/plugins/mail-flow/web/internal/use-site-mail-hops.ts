import { useEffect, useState } from "react";
import { useClockParam, useLive } from "@plugins/network/plugins/live/web";
import {
  foldResource,
  type ResourceResult,
  type ResourceUnavailable,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import type { DateFormatter } from "@plugins/fields/plugins/date/plugins/format/core";
import type { EmailHopStatus } from "@plugins/apps/plugins/mail/plugins/health/core";
import {
  mailAccountStatus,
  type MailAccountStatus,
} from "@plugins/apps/plugins/mail/plugins/cache/core";
import {
  SITE_MAIL_TODAY,
  siteMailFlowState,
  siteMailHops,
  type Clock,
  type MailReach,
  type SiteHopId,
  type SiteMailHops,
} from "../../core";

/** The longest delay setTimeout honours. */
const MAX_TIMEOUT_MS = 2 ** 31 - 1;

/** An instant as a step's line says it: the time today, else the date and time. */
export function clockOf(fmt: DateFormatter, now: number): Clock {
  const today = new Date(now).toDateString();
  return (iso) => {
    const at = new Date(iso);
    return at.toDateString() === today ? fmt.time(at) : fmt.dateTime(at);
  };
}

/** Whether the Mail app can look in its mailbox, from its account status. */
export function mailReachOf(
  read: ResourceResult<MailAccountStatus> | ResourceUnavailable,
): MailReach {
  switch (read.status) {
    case "loading":
      return { kind: "pending" };
    case "error":
      return { kind: "unreadable", why: "the Mail account can't be read" };
    case "unavailable":
      return { kind: "unreadable", why: "no Mail app here" };
    case "ready":
      break;
  }
  const s = read.data;
  switch (s.kind) {
    case "none":
      return { kind: "unreadable", why: "the Mail app has no account" };
    case "not-connected":
      return { kind: "unreadable", why: "the Mail app is disconnected" };
    case "account":
      return s.connection === "offline"
        ? { kind: "unreadable", why: "offline" }
        : { kind: "connected", address: s.address };
  }
}

const ALL_PENDING: Record<SiteHopId, EmailHopStatus> = {
  site: { level: "pending" },
  resend: { level: "pending" },
  mx: { level: "pending" },
  routing: { level: "pending" },
  gmail: { level: "pending" },
};

/**
 * The site-side steps as they stand. Time alone moves them (a mail check's
 * deadline, a delay's alarm, the schedule going stale), so `now` is state,
 * refreshed by ONE timer to the next such instant.
 */
export function useSiteMailHops(): SiteMailHops {
  const read = useLive(siteMailFlowState, {
    today: useClockParam(SITE_MAIL_TODAY),
  });
  const mail = mailReachOf(useLive(mailAccountStatus));
  const fmt = useDateFormatter();
  const [now, setNow] = useState(() => Date.now());
  const clock = clockOf(fmt, now);
  const hops: SiteMailHops = foldResource(read, {
    loading: (): SiteMailHops => ({
      hops: ALL_PENDING,
      lead: null,
      nextChangeAt: null,
      checking: false,
    }),
    error: (error): SiteMailHops => ({
      hops: {
        site: {
          level: "unknown",
          note: `Couldn't read the site's mail facts: ${error.message}`,
        },
        resend: { level: "unknown", note: "—" },
        mx: { level: "unknown", note: "—" },
        routing: { level: "unknown", note: "—" },
        gmail: { level: "unknown", note: "—" },
      },
      lead: null,
      nextChangeAt: null,
      checking: false,
    }),
    ready: (state) => siteMailHops(state, mail, now, clock),
  });
  const nextChangeAt = hops.nextChangeAt;
  useEffect(() => {
    if (nextChangeAt === null) return;
    const wait = Math.min(
      MAX_TIMEOUT_MS,
      Math.max(0, nextChangeAt - Date.now()),
    );
    const id = setTimeout(
      () => setNow(Math.max(Date.now(), nextChangeAt)),
      wait,
    );
    return () => clearTimeout(id);
  }, [nextChangeAt]);
  return hops;
}

export const useSiteHop = (): EmailHopStatus => useSiteMailHops().hops.site;
export const useResendHop = (): EmailHopStatus => useSiteMailHops().hops.resend;
export const useMxHop = (): EmailHopStatus => useSiteMailHops().hops.mx;
export const useRoutingHop = (): EmailHopStatus =>
  useSiteMailHops().hops.routing;
export const useGmailHop = (): EmailHopStatus => useSiteMailHops().hops.gmail;
