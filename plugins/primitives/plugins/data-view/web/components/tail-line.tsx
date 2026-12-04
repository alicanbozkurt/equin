import type { ReactNode } from "react";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useNow } from "@plugins/primitives/plugins/relative-time/web";
import type { DataViewTail } from "../../core";

/**
 * A list's tail line (`footnote={(tail) => <DataViewTailLine tail={tail} />}`):
 * one quiet line under the rows that always says where the read stands at
 * its end — loading more (what it waits on, and when it resumes), more to
 * scroll to, the end, or a failure with Retry. `text` is the list's own
 * sentence for the state (Mail: "Checking older mail… back to 12 Nov");
 * absent, a generic one. A failure always carries its Retry.
 */
export function DataViewTailLine(props: {
  tail: DataViewTail;
  text?: ReactNode;
}): ReactNode {
  const { tail, text } = props;
  return (
    <Text
      variant="caption"
      tone="faint"
      className="block py-md"
      data-tail={tail.kind}
    >
      {text ?? <GenericTail tail={tail} />}
      {tail.kind === "failed" ? (
        <>
          {" · "}
          <Button variant="link" onClick={() => tail.retry()}>
            Retry
          </Button>
        </>
      ) : null}
    </Text>
  );
}

function GenericTail({ tail }: { tail: DataViewTail }): ReactNode {
  switch (tail.kind) {
    case "growing":
      return tail.wait === undefined ? (
        "Loading more…"
      ) : (
        <>
          {tail.wait.on}
          <ResumesIn until={tail.wait.until} />
        </>
      );
    case "more":
      return "Scroll down to load more";
    case "end":
      return tail.rows === 1
        ? "End of the list · 1 row"
        : `End of the list · ${tail.rows} rows`;
    case "failed":
      return "Couldn't load more";
    case "stopped":
      return null;
  }
}

/**
 * " · resumes in 18 s" while a wait says when it should end (`until`, the
 * server's estimate), ticking each second; nothing once it is due or unsaid.
 */
export function ResumesIn({ until }: { until?: number }): ReactNode {
  return until === undefined ? null : <ResumesInTicking until={until} />;
}

function ResumesInTicking({ until }: { until: number }): ReactNode {
  const now = useNow(1000);
  const s = Math.ceil((until - now) / 1000);
  if (s <= 0) return null;
  return s < 60
    ? ` · resumes in ${s} s`
    : ` · resumes in ${Math.ceil(s / 60)} min`;
}
