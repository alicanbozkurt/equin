import type { ReactNode } from "react";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { RowIsland } from "@plugins/primitives/plugins/css/plugins/row/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  Button,
  cn,
  ControlSizeProvider,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { useCopyToClipboard } from "@plugins/primitives/plugins/copy-to-clipboard/web";
import { useNow } from "@plugins/primitives/plugins/relative-time/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import { useClaudeQuota } from "@plugins/conversations/plugins/runtime-sdk/web";
import {
  MailFactSchema,
  type MailFact,
} from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { rowFactMarks, type FactMark } from "../../core";

const copyIcon = symbol("content-copy");
const copiedIcon = symbol("check");

/** The row's fact (the cache carries it opaque): parsed by its owner's schema, loudly. */
export function parseRowFact(
  fact: Readonly<Record<string, unknown>> | null,
): MailFact | null {
  return fact === null ? null : MailFactSchema.parse(fact);
}

/**
 * What a thread row shows of its sort and fact (the prototype's `factChip`),
 * in plain grey before its labels: "sorting…" while it is not sorted yet,
 * "Could not sort" once the model gave up, else its fact — a code that still works
 * with its time left and Copy, an amount due, a deadline, a date, a
 * parcel's steps, a receipt's amount, a pull request waiting on the user.
 * Nothing when there is nothing to say.
 */
export function ThreadFactMarks({
  fact,
  sortState,
}: {
  fact: Readonly<Record<string, unknown>> | null;
  sortState: "sorting" | "failed" | "sorted" | null;
}): ReactNode {
  // Its tooltip only needs the hover: the row's island, its press the row's.
  if (sortState === "sorting")
    return (
      <RowIsland presses="row">
        <SortingMark />
      </RowIsland>
    );
  if (sortState === "failed") {
    return (
      <RowIsland presses="row">
        <Text
          variant="caption"
          tone="faint"
          className="whitespace-nowrap"
          title="The model could not sort it: it stays here, and is tried again"
        >
          Could not sort
        </Text>
      </RowIsland>
    );
  }
  const parsed = parseRowFact(fact);
  if (parsed === null) return null;
  // A code's time left moves: only its row runs a clock.
  return parsed.kind === "code" ? (
    <CodeMarks fact={parsed} />
  ) : (
    <Marks fact={parsed} now={null} />
  );
}

function CodeMarks({ fact }: { fact: MailFact }): ReactNode {
  const now = useNow(15_000);
  return <Marks fact={fact} now={new Date(now)} />;
}

function Marks({ fact, now }: { fact: MailFact; now: Date | null }): ReactNode {
  const fmt = useDateFormatter();
  const marks = rowFactMarks(fact, now ?? new Date(), fmt);
  if (marks.length === 0) return null;
  return (
    <Line className="gap-sm">
      {marks.map((m, i) => (
        <FactMarkView key={i} mark={m} />
      ))}
    </Line>
  );
}

/**
 * The prototype's "sorting…": a pulsing dot and the word, faint. While the
 * Claude account is at its usage limit nothing is sorting — the model call
 * waits for quota — so it says "waiting for quota" instead, with no pulse,
 * and when it resets. Plain content: a row places it in its own `RowIsland`
 * (the reader's chip draws it outside any row).
 */
export function SortingMark(): ReactNode {
  const quota = useClaudeQuota();
  const fmt = useDateFormatter();
  const exhausted =
    quota.status === "ready" && quota.data.kind === "exhausted"
      ? quota.data
      : null;
  if (exhausted !== null)
    return (
      <Text
        variant="caption"
        tone="faint"
        className="whitespace-nowrap"
        title={`Not sorted yet: Claude's usage limit is reached. It is sorted once quota is back — ${fmt.dateTime(new Date(exhausted.resetsAt))} at the latest`}
      >
        waiting for quota
      </Text>
    );
  return (
    <Line
      className="gap-xsm whitespace-nowrap"
      title="Not sorted yet: it moves to its bundle, or stays here, once it is"
    >
      <span
        aria-hidden
        className="size-1.75 animate-pulse rounded-full bg-primary"
      />
      <Text variant="caption" tone="faint">
        sorting…
      </Text>
    </Line>
  );
}

function FactMarkView({ mark }: { mark: FactMark }): ReactNode {
  switch (mark.kind) {
    case "steps":
      return (
        <RowIsland presses="row">
          <DeliverySteps step={mark.step} label={mark.label} />
        </RowIsland>
      );
    case "copy":
      // Its own press: a click copies, never opens the row.
      return (
        <RowIsland>
          <ControlSizeProvider size="xs">
            <CopyCode code={mark.code} />
          </ControlSizeProvider>
        </RowIsland>
      );
    case "text":
      return (
        <RowIsland presses="row">
          <Text
            variant="caption"
            tone={mark.mono === true ? "default" : "muted"}
            title={mark.title}
            className={cn(
              "whitespace-nowrap tabular-nums",
              mark.strong === true && "font-medium",
              mark.mono === true && "font-mono tracking-wider",
            )}
          >
            {mark.text}
          </Text>
        </RowIsland>
      );
  }
}

/** A parcel's progress (the prototype's `.steps`): four ticks, the reached ones darker, and its label. */
export function DeliverySteps({
  step,
  label,
}: {
  step: 1 | 2 | 3 | 4;
  label: string;
}): ReactNode {
  return (
    <Line className="gap-xsm" title={label}>
      <Line className="w-7 gap-px" aria-hidden>
        {[1, 2, 3, 4].map((i) => (
          <Fill
            key={i}
            className={cn(
              "h-1 rounded-full",
              i <= step ? "bg-faint-foreground" : "bg-border",
            )}
          />
        ))}
      </Line>
      <Text variant="caption" tone="muted" className="whitespace-nowrap">
        {label}
      </Text>
    </Line>
  );
}

/** Copy a code: "Copy", then "Copied" for a moment. */
export function CopyCode({
  code,
  solid = false,
}: {
  code: string;
  solid?: boolean;
}): ReactNode {
  const { copy, copied } = useCopyToClipboard(code);
  return (
    <Button
      variant={solid && !copied ? "default" : "ghost"}
      onClick={(e) => {
        e.stopPropagation();
        copy();
      }}
      aria-label={copied ? "Copied" : `Copy ${code}`}
    >
      <Icon icon={copied ? copiedIcon : copyIcon} />
      {copied ? "Copied" : "Copy"}
    </Button>
  );
}
