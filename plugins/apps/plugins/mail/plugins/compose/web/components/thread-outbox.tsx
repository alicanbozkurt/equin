import { useMemo, type ReactNode } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import { foldResource } from "@plugins/network/plugins/live/plugins/live-state/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import {
  Inset,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Spinner } from "@plugins/primitives/plugins/css/plugins/spinner/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  cn,
  WithTooltip,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { mailThreadOutbox, type ThreadSend } from "../../core";

const checkIcon = symbol("check");

/** What a thread pane needs to draw its sends: the draft messages they replace, and the sends themselves. */
export type ThreadOutbox = {
  /** The provider's draft messages of sends on their way: the thread draws the send in their place. */
  hide: ReadonlySet<string>;
  /** The sends on their way, drawn after the thread's last message — a sent one until the thread holds its message. */
  tail: (thread: { messages: readonly { id: string }[] }) => ReactNode;
};

const NONE: ReadonlySet<string> = new Set();

/**
 * A thread's sends on their way (`mail.thread-outbox`), for `ThreadReader`'s
 * `hide` and `tail`: each drawn at the end of the thread as an open message
 * whose status — a spinner while queued or sending, a check once sent — says
 * where it is on hover. A sent one stays until the thread lists the message
 * it became, which then opens in its place (the reader opens a message that
 * arrives). Until the outbox is read, the thread draws as the cache has it.
 */
export function useThreadOutbox(threadId: string): ThreadOutbox {
  const read = useLive(mailThreadOutbox, { threadId });
  const sends = foldResource<typeof read, readonly ThreadSend[] | Error | null>(
    read,
    {
      // Not read yet: the thread draws as the cache has it.
      loading: () => null,
      error: (error) => error,
      ready: (d) => d.sends,
    },
  );
  return useMemo((): ThreadOutbox => {
    if (sends instanceof Error)
      return {
        hide: NONE,
        tail: () => (
          <Inset t="md">
            <Text variant="caption" tone="faint">
              Could not read the messages being sent: {sends.message}
            </Text>
          </Inset>
        ),
      };
    if (sends === null || sends.length === 0)
      return { hide: NONE, tail: () => null };
    const hide = new Set(
      sends.flatMap((s) =>
        s.draftMessageId === null ? [] : [s.draftMessageId],
      ),
    );
    return {
      hide,
      tail: (thread) => {
        const listed = new Set(thread.messages.map((m) => m.id));
        return sends
          .filter(
            (s) => s.sentMessageId === null || !listed.has(s.sentMessageId),
          )
          .map((s) => <OutgoingMessage key={s.draftId} send={s} />);
      },
    };
  }, [sends]);
}

const STATUS: Record<ThreadSend["state"], { label: string; tooltip: string }> =
  {
    queued: {
      label: "Sending…",
      tooltip:
        "Sending in a moment — you can still undo it from the Sending… bar",
    },
    sending: {
      label: "Sending…",
      tooltip: "Handing it to your mail provider",
    },
    sent: {
      label: "Sent",
      tooltip: "Sent — it shows here as the thread's message in a moment",
    },
  };

/**
 * One send on its way, drawn as the reader draws an open message (the same
 * rule above it, the 32px lead, the name's line, the body under it): the
 * lead is its status — a spinning ring, a check once sent — and the time's
 * place says it in words, the tooltip in full.
 */
function OutgoingMessage({ send }: { send: ThreadSend }): ReactNode {
  const status = STATUS[send.state];
  const sent = send.state === "sent";
  return (
    <Inset
      t="md"
      b="xs"
      className="border-t border-border first:border-t-0"
      data-mail-outgoing={send.draftId}
      aria-busy={!sent}
    >
      <Stack gap="md">
        <WithTooltip content={status.tooltip}>
          <Line className="w-full gap-smd">
            <Center
              axis="both"
              aria-hidden
              className={cn(
                "size-8 rounded-full bg-hover-fill text-muted-foreground",
                rigidClass(),
              )}
            >
              {sent ? (
                <Icon icon={checkIcon} className="size-4" />
              ) : (
                <Spinner shape="ring" className="size-4" />
              )}
            </Center>
            <Fill>
              <Text variant="label" className="truncate font-semibold">
                You
              </Text>
            </Fill>
            <Text
              variant="caption"
              tone="faint"
              role="status"
              className={rigidClass()}
            >
              {status.label}
            </Text>
          </Line>
        </WithTooltip>
        <Text
          variant="body"
          tone={sent ? undefined : "muted"}
          className="whitespace-pre-wrap break-words"
        >
          {send.text}
        </Text>
      </Stack>
    </Inset>
  );
}
