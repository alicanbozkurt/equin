import { useEffect, useState, type ReactNode } from "react";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Button } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useNow } from "@plugins/primitives/plugins/relative-time/web";
import type { DataViewTail } from "../../core";

/**
 * How long a growth runs before the tail line says so: a page that lands
 * sooner was never waited on, and a line flashing for it is noise.
 */
const WAIT_SHOWN_AFTER_MS = 1000;

/**
 * A list's tail line (`footnote={(tail) => <DataViewTailLine tail={tail} />}`):
 * one quiet line under the rows, drawn only while the user waits on the read
 * or must act on it — loading more once it has taken over a second (what it
 * waits on, and when it resumes), or a failure with its Retry. More to
 * scroll to, the end and a stopped read draw nothing: more rows arrive as
 * the list is scrolled, so saying so is noise. `text` is the list's own
 * sentence for the state (Mail: "Checking older mail… back to 12 Nov");
 * absent, a generic one.
 */
export function DataViewTailLine(props: {
  tail: DataViewTail;
  text?: ReactNode;
}): ReactNode {
  const { tail, text } = props;
  const waited = useHeldFor(tail.kind === "growing", WAIT_SHOWN_AFTER_MS);
  if (tail.kind !== "failed" && !(tail.kind === "growing" && waited)) {
    return null;
  }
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
    case "failed":
      return "Couldn't load more";
    case "more":
    case "end":
    case "stopped":
      return null;
  }
}

/** True once `on` has held for `ms`; false again the moment it drops. */
function useHeldFor(on: boolean, ms: number): boolean {
  const [held, setHeld] = useState(false);
  useEffect(() => {
    if (!on) return;
    const id = setTimeout(() => setHeld(true), ms);
    return () => {
      clearTimeout(id);
      setHeld(false);
    };
  }, [on, ms]);
  return on && held;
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
