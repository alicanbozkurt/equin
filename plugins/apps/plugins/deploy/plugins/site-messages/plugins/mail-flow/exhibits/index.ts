import { appExhibit } from "@plugins/plugin-meta/plugins/exhibits/core";

// App exhibits: the Mail app step's callout draws the provider's connect
// surface, a slot only the live app registers. Each state is the
// prototype's (proto-1796061481-ghcf57?direction=flow), on fixture facts.
export default [
  appExhibit({
    id: "email-row/ok",
    label: "Email row — all green, mail check in the Inbox",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/ok"),
  }),
  appExhibit({
    id: "email-row/spam",
    label: "Email row — the mail check lands in Spam",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/spam"),
  }),
  appExhibit({
    id: "email-row/bounced",
    label: "Email row — bounced: no forwarding rule",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/bounced"),
  }),
  appExhibit({
    id: "email-row/suppressed",
    label: "Email row — hello@ suppressed by Resend",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/suppressed"),
  }),
  appExhibit({
    id: "email-row/missing",
    label: "Email row — mail check missing: the MX points elsewhere",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/missing"),
  }),
  appExhibit({
    id: "email-row/disconnected",
    label: "Email row — the Mail app lost its account",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/disconnected"),
  }),
  appExhibit({
    id: "email-row/delayed",
    label: "Email row — delivery delayed, Resend retrying",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/delayed"),
  }),

  appExhibit({
    id: "email-row/asked",
    label: "Email row — Check again pressed, waiting for the site's check",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/asked"),
  }),
  appExhibit({
    id: "email-row/rechecking",
    label: "Email row — the asked check is on its way",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/rechecking"),
  }),
  appExhibit({
    id: "email-row/ask-missed",
    label: "Email row — the asked check never came back",
    home: "chrome",
    widths: [460],
    load: () => import("./internal/ask-missed"),
  }),
];
