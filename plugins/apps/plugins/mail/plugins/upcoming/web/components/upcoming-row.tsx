import type { ReactNode } from "react";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { RowIsland } from "@plugins/primitives/plugins/css/plugins/row/web";
import { Stack } from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import { listTime } from "@plugins/apps/plugins/mail/plugins/shell/core";
import type { MailUpcomingRow } from "@plugins/apps/plugins/mail/plugins/sorting/core";
import { DONE_LABEL } from "@plugins/apps/plugins/mail/plugins/threads/core";
import { agendaLine, dateTile, type AgendaMark } from "../internal/agenda";

const doneIcon = symbol("check");

/** The row's lead (the prototype's `.dt`): the weekday or month over the day, today in the accent. */
export function UpcomingDateTile({
  row,
  now,
}: {
  row: MailUpcomingRow;
  now: Date;
}): ReactNode {
  const fmt = useDateFormatter();
  const tile = dateTile(row.when, now, fmt);
  return (
    <Stack
      gap="none"
      align="center"
      aria-hidden
      className={cn("w-8.5", rigidClass(), tile.today && "text-primary-text")}
    >
      <Text
        variant="eyebrow"
        className={tile.today ? "text-primary-text" : "text-faint-foreground"}
      >
        {tile.top}
      </Text>
      <Text
        variant="heading"
        className={cn("tabular-nums", tile.today && "text-primary-text")}
      >
        {tile.day}
      </Text>
    </Stack>
  );
}

/**
 * One dated thing, as the prototype's agenda row: the title (bold while its
 * mail is unread), under it when, where and with whom; on the right only
 * what the user has to do (a balance, a bill to pay, a deadline, a parcel's
 * steps) and Done when its mail is out of the Inbox; the mail's own time last.
 */
export function UpcomingRow({
  row,
  now,
}: {
  row: MailUpcomingRow;
  now: Date;
}): ReactNode {
  const fmt = useDateFormatter();
  const line = agendaLine(row, now, fmt);
  const marks = [
    ...line.marks.map((m, i) => <Mark key={i} mark={m} />),
    ...(row.done === true
      ? [
          <Line
            key="done"
            className="gap-2xs"
            title="Out of the Inbox, still coming up"
          >
            <Icon icon={doneIcon} className="size-3 text-faint-foreground" />
            <Text variant="caption" tone="muted">
              {DONE_LABEL}
            </Text>
          </Line>,
        ]
      : []),
  ];
  return (
    <Line className="w-full gap-md" data-unread={row.unread || undefined}>
      <Fill>
        <Stack gap="none">
          <RowIsland presses="row">
            <Text
              variant="label"
              className={cn(
                "truncate",
                row.unread
                  ? "font-semibold text-foreground"
                  : "font-medium text-muted-foreground",
              )}
            >
              {row.title}
            </Text>
          </RowIsland>
          {line.sub !== "" ? (
            <Text variant="caption" tone="faint" className="truncate">
              {line.sub}
            </Text>
          ) : null}
        </Stack>
      </Fill>
      {marks.length > 0 ? <Line className="gap-sm">{marks}</Line> : null}
      {/* When the mail came; nothing once its thread left the cache. */}
      <Text
        variant="caption"
        tone="faint"
        className={cn("w-19 text-right tabular-nums", rigidClass())}
        title={
          row.receivedAt === null
            ? undefined
            : `Received ${fmt.dateTime(row.receivedAt, { now })}`
        }
      >
        {row.receivedAt === null ? "" : listTime(row.receivedAt, now, fmt)}
      </Text>
    </Line>
  );
}

function Mark({ mark }: { mark: AgendaMark }): ReactNode {
  if (mark.kind === "steps") {
    return (
      <Line className="gap-xsm" title={mark.label}>
        <Line className="w-7 gap-px" aria-hidden>
          {[1, 2, 3, 4].map((i) => (
            <Fill
              key={i}
              className={cn(
                "h-1 rounded-full",
                i <= mark.step ? "bg-faint-foreground" : "bg-border",
              )}
            />
          ))}
        </Line>
        <Text variant="caption" tone="muted">
          {mark.label}
        </Text>
      </Line>
    );
  }
  return (
    <Text
      variant="caption"
      tone="muted"
      className={cn(
        "whitespace-nowrap tabular-nums",
        mark.strong && "font-semibold",
      )}
    >
      {mark.text}
    </Text>
  );
}
