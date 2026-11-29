import { MAX_EVENT_PROP_VALUE_LENGTH } from "./collect-body";
import { OUTBOUND_PROPS } from "./outbound";

/**
 * The event a move to another page of the site records when a click caused
 * it — sent by the tracker when the path changes, never by the control, so no
 * link, button or card has to opt in. A move with no click before it (Back,
 * Forward, a redirect, a typed address) records nothing.
 *
 * Recorded on the page the click was made on: its hit's path is the page
 * left, the way an `outbound_click` is recorded on the page it leaves.
 */
export const NAV_CLICK_EVENT = "nav_click";

/**
 * How long after a click a path change still counts as its doing. A click's
 * navigation runs in its handler or one view transition later (the demo's
 * morph), well under it; a click that navigated nothing is forgotten by the
 * next path change past it.
 */
export const NAV_CLICK_WINDOW_MS = 1500;

/** The props of {@link NAV_CLICK_EVENT}: the same keys as an outbound click's. */
export const NAV_CLICK_PROPS = OUTBOUND_PROPS;

export type NavClickProps = Record<
  (typeof NAV_CLICK_PROPS)[keyof typeof NAV_CLICK_PROPS],
  string
>;

/** A click inside the site, waiting to see whether the path changes after it. */
export interface NavClickCause {
  /** The page path the click was made on. */
  page: string;
  /** The clicked control's placement (`data-link-placement`, else its section). */
  link: string;
  /** When it was clicked, on the wall clock. */
  at: number;
}

/**
 * What a path change from `from` to `to` at `now` records, given the latest
 * click: `nav_click` props when that click was on `from` within
 * {@link NAV_CLICK_WINDOW_MS}, else null (no click caused it). A prop value
 * is cut to the collector's bound.
 */
export function navClickProps({
  cause,
  from,
  to,
  now,
}: {
  cause: NavClickCause | null;
  from: string;
  to: string;
  now: number;
}): NavClickProps | null {
  if (cause === null || cause.page !== from) return null;
  if (now - cause.at > NAV_CLICK_WINDOW_MS || now < cause.at) return null;
  const cut = (v: string) => v.slice(0, MAX_EVENT_PROP_VALUE_LENGTH);
  return {
    [NAV_CLICK_PROPS.to]: cut(to),
    [NAV_CLICK_PROPS.page]: cut(from),
    [NAV_CLICK_PROPS.link]: cut(cause.link),
  };
}
