import type { ReactNode } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import {
  DataViewTailLine,
  DataViewTailResumesIn as ResumesIn,
  type DataViewTail,
} from "@plugins/primitives/plugins/data-view/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import {
  mailCoverage,
  type MailCoverage,
} from "@plugins/apps/plugins/mail/plugins/cache/core";

/**
 * The thread list's end line (the user's call, dec-1796231539-6yh20q): it
 * always says where the list stands, in the list's quiet style —
 * - checking older mail: "Checking older mail… back to 12 Nov · 140+ in
 *   bundles";
 * - held by Gmail's minute (the user's own reads go first): "Paused while
 *   Gmail is busy · resumes in 18 s";
 * - scrolled away: "Checked back to 12 Nov · scroll down to keep going";
 * - the end: "End of Inbox · all 364 conversations checked";
 * - failed: "Couldn't load older mail · Retry".
 * How far back, and how many went into bundles, is the cache's own answer
 * for the list's question (`mail.coverage`), so it moves while a growth
 * adds no row; bundle counts read "N+" until the end.
 */
export function ThreadsTail(props: {
  tail: DataViewTail;
  viewName: string;
}): ReactNode {
  const { tail, viewName } = props;
  // The read's filter (every Mail view has one: the locked spam / trash
  // rule); none — a sectioned read's, whose question is per section — no
  // coverage is asked.
  const read = useLive(
    mailCoverage,
    tail.where === undefined ? null : { where: JSON.stringify(tail.where) },
  );
  const coverage: Extract<MailCoverage, { kind: "covered" }> | null =
    read.status === "ready" && read.data.kind === "covered" ? read.data : null;
  const fmt = useDateFormatter();
  const back =
    coverage?.checkedBack == null
      ? null
      : fmt.date(new Date(coverage.checkedBack));
  const bundled =
    coverage === null || coverage.bundled === 0
      ? ""
      : ` · ${coverage.bundled}${coverage.exhausted ? "" : "+"} in bundles`;
  let text: ReactNode;
  switch (tail.kind) {
    case "growing":
      text =
        tail.wait === undefined ? (
          `Checking older mail…${back === null ? "" : ` back to ${back}`}${bundled}`
        ) : (
          <>
            Paused while Gmail is busy
            <ResumesIn until={tail.wait.until} />
          </>
        );
      break;
    case "more":
      text =
        back === null
          ? "Scroll down to keep going"
          : `Checked back to ${back}${bundled} · scroll down to keep going`;
      break;
    case "end":
      text =
        coverage === null
          ? `End of ${viewName}`
          : `End of ${viewName} · all ${coverage.threads} ${coverage.threads === 1 ? "conversation" : "conversations"} checked`;
      break;
    case "failed":
      text = "Couldn't load older mail";
      break;
    case "stopped":
      return null;
  }
  return <DataViewTailLine tail={tail} text={text} />;
}
