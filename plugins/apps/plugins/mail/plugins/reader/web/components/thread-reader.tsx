import { useMemo, useState, useSyncExternalStore, type ReactNode } from "react";
import { useDateFormatter } from "@plugins/fields/plugins/date/plugins/format/web";
import { useLive } from "@plugins/network/plugins/live/web";
import { ResourceError } from "@plugins/network/plugins/live/plugins/live-state/web";
import { assetPath } from "@plugins/infra/plugins/endpoints/core";
import { useAssetSrc } from "@plugins/infra/plugins/endpoints/web";
import { useTransport } from "@plugins/primitives/plugins/networking/web";
import { InlineFrame } from "@plugins/primitives/plugins/embed/plugins/frame/web";
import { Bar } from "@plugins/primitives/plugins/bar/web";
import { Center } from "@plugins/primitives/plugins/css/plugins/center/web";
import { OverlayInteractive } from "@plugins/primitives/plugins/css/plugins/overlay/web";
import { Fill } from "@plugins/primitives/plugins/css/plugins/fill/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import {
  Rigid,
  rigidClass,
} from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Scroll } from "@plugins/primitives/plugins/css/plugins/scroll/web";
import {
  Inset,
  Stack,
} from "@plugins/primitives/plugins/css/plugins/spacing/web";
import { Cluster } from "@plugins/primitives/plugins/css/plugins/cluster/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { Placeholder } from "@plugins/primitives/plugins/css/plugins/placeholder/web";
import {
  buttonVariants,
  cn,
} from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { IconButton } from "@plugins/primitives/plugins/icon-button/web";
import { useCopyToClipboard } from "@plugins/primitives/plugins/copy-to-clipboard/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { useOpenPane } from "@plugins/primitives/plugins/pane/web";
import {
  AssetThumbnail,
  ImageGallery,
} from "@plugins/primitives/plugins/overlay/plugins/image-viewer/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { MailProviderConnect } from "@plugins/apps/plugins/mail/plugins/provider/web";
import { MailProviderChoice } from "@plugins/apps/plugins/mail/plugins/cache/web";
import {
  avatarColor,
  fullName,
  initials,
  listTime,
} from "@plugins/apps/plugins/mail/plugins/shell/core";
import {
  mailAttachment,
  mailThread,
  type MailThreadRefusal,
  type ReaderAttachment,
  type ReaderMessage,
  type ReaderThread,
} from "../../core";
import {
  useInlineImageSrcs,
  withInlineImages,
} from "../internal/inline-images";
import { mailFrameDocument } from "../internal/mail-frame";
import {
  attachmentFile,
  attachmentName,
  formatFileSize,
  opensInImageViewer,
  useOpensInPane,
} from "../internal/attachment-file";
import { mailAttachmentPane } from "../panes";

const checkIcon = symbol("check");
const contentCopyIcon = symbol("content-copy");
const attachIcon = symbol("attach-file");
const downloadIcon = symbol("download");

/**
 * One thread, as the prototype's reading pane: a bar, the subject
 * with its message count, then every message oldest first — the last one
 * and the unread ones open, the others folded to one line (a click opens
 * one). An HTML body is framed (`InlineFrame fit`: an opaque origin under the
 * mail policy, as tall as the message); a text body is text. Each message
 * lists its files (open in a tab, or download). The bar carries the caller's
 * `lead` at its start (the pane's way back), then at its end Copy thread ID
 * and the caller's `tools` (the thread's triage, then the pane's close).
 */
export function ThreadReader({
  threadId,
  lead,
  tools,
  labels,
  footer,
}: {
  threadId: string;
  /** The thread's labels, drawn under its subject (absent: none). */
  labels?: ReactNode;
  /** Drawn under the thread once it is read (the reply box), given the thread. */
  footer?: (thread: ReaderThread) => ReactNode;
  /** Drawn at the bar's start: the pane's way back, when it has one (absent: none). */
  lead?: ReactNode;
  /** The thread's tools (its triage, the pane's close), drawn at the bar's end (absent: none). */
  tools?: ReactNode;
}): ReactNode {
  const read = useLive(mailThread, { id: threadId });
  let body: ReactNode;
  if (read.status === "loading") {
    body = (
      <Inset x="xl" y="lg">
        <Loading variant="rows" count={6} />
      </Inset>
    );
  } else if (read.status === "error") {
    body = <ReadFailure error={read.error} />;
  } else {
    // Keyed by thread: another thread starts with its own folds.
    body = <ThreadBody key={read.data.id} thread={read.data} labels={labels} />;
  }
  // The prototype's `.pane`: a card-toned surface ruled off the list, its
  // toolbar row 46px (`.rbar`). It fills the column from the top: the
  // prototype raises it under the list's 48px bar, but here that bar ends at
  // the list's column, so the band above the card was an empty gap. Laid over
  // the list (a narrow surface: the pane's `overlayBelow`) the card is the
  // interactive part.
  return (
    <Stack
      gap="none"
      as={OverlayInteractive}
      className="h-full min-h-0 border-l border-border bg-card"
    >
      <Bar className="h-11.5">
        {lead}
        <Fill />
        <CopyThreadId threadId={threadId} />
        {tools}
      </Bar>
      {body}
      {footer !== undefined && read.status === "ready"
        ? footer(read.data)
        : null}
    </Stack>
  );
}

/**
 * Copies the thread's id (`thread-…`, the one its URL and an agent prompt
 * name it by). The button's own check-mark flash is the feedback; no toast.
 */
function CopyThreadId({ threadId }: { threadId: string }): ReactNode {
  const { copy, copied } = useCopyToClipboard(threadId);
  return (
    <IconButton
      icon={copied ? checkIcon : contentCopyIcon}
      label="Copy thread ID"
      tooltip={copied ? "Copied" : "Copy thread ID"}
      onClick={copy}
    />
  );
}

function ReadFailure({ error }: { error: Error }): ReactNode {
  const code =
    error instanceof ResourceError
      ? (error.code as MailThreadRefusal | null)
      : null;
  if (code === "not-connected") {
    return <MailProviderConnect message={error.message} />;
  }
  if (code === "provider-not-chosen") {
    return <MailProviderChoice message={error.message} />;
  }
  return (
    <Center axis="both" className="h-full p-xl">
      <Placeholder tone={code === null ? "error" : undefined}>
        {code === "gone"
          ? "This conversation is no longer in your mailbox."
          : error.message}
      </Placeholder>
    </Center>
  );
}

function ThreadBody({
  thread,
  labels,
}: {
  thread: ReaderThread;
  labels: ReactNode;
}): ReactNode {
  const now = useMemo(() => new Date(), []);
  const last = thread.messages.at(-1)?.id;
  // The last message and the unread ones are open; a click opens another.
  const [open, setOpen] = useState<ReadonlySet<string>>(
    () =>
      new Set(
        thread.messages
          .filter((m) => m.unread || m.id === last)
          .map((m) => m.id),
      ),
  );
  const toggle = (id: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  return (
    // The thread fills the pane, so the reply box sits at its foot.
    // The thread's image files are one gallery: ← / → steps between them.
    <ImageGallery>
      <Scroll fill data-mail-thread={thread.id}>
        <Inset x="xl" t="lg" b="xl">
          <Stack gap="lg">
            <Cluster gap="sm">
              <Text as="h2" variant="title" className="tracking-tight">
                {thread.subject === "" ? "(no subject)" : thread.subject}
              </Text>
              {thread.messages.length > 1 ? (
                <Text
                  variant="caption"
                  tone="faint"
                  className="rounded-full border border-border px-xsm whitespace-nowrap"
                >
                  {thread.messages.length} messages
                </Text>
              ) : null}
            </Cluster>
            {labels}
            <Stack gap="none">
              {thread.messages.map((m) =>
                open.has(m.id) ? (
                  <OpenMessage
                    key={m.id}
                    threadId={thread.id}
                    message={m}
                    now={now}
                    onFold={m.id === last ? undefined : () => toggle(m.id)}
                  />
                ) : (
                  <FoldedMessage
                    key={m.id}
                    threadId={thread.id}
                    message={m}
                    now={now}
                    onOpen={() => toggle(m.id)}
                  />
                ),
              )}
            </Stack>
          </Stack>
        </Inset>
      </Scroll>
    </ImageGallery>
  );
}

function Avatar({
  who,
  large,
}: {
  who: ReaderMessage["from"];
  /** The open message's (32px); else a folded one's (18px). */
  large: boolean;
}): ReactNode {
  const key = who === null ? "?" : fullName(who);
  return (
    <Center
      axis="both"
      aria-hidden
      className={cn(
        "rounded-full text-white",
        large ? "size-8" : "size-4.5",
        rigidClass(),
      )}
      style={{ backgroundColor: avatarColor(key) }}
    >
      <Text
        variant="caption"
        className={cn("font-semibold", !large && "text-3xs")}
      >
        {who === null ? "?" : initials(who.name, who.address)}
      </Text>
    </Center>
  );
}

/**
 * A folded message: who, its first line, when — a click opens it. Its files
 * stay under that line (aligned with the sender's name), each openable as in
 * the open message.
 */
function FoldedMessage({
  threadId,
  message: m,
  now,
  onOpen,
}: {
  threadId: string;
  message: ReaderMessage;
  now: Date;
  onOpen: () => void;
}): ReactNode {
  const fmt = useDateFormatter();
  const line = (
    <Line
      as="button"
      type="button"
      onClick={onOpen}
      className="h-9.5 w-full gap-smd text-left text-muted-foreground hover:text-foreground"
    >
      <Avatar who={m.from} large={false} />
      <Rigid className="w-26">
        <Text variant="label" className="truncate text-foreground">
          {m.from === null ? "(unknown)" : fullName(m.from)}
        </Text>
      </Rigid>
      <Fill>
        <Text variant="label" tone="faint" className="truncate font-normal">
          {m.preview}
        </Text>
      </Fill>
      <Rigid>
        <Text variant="caption" tone="faint" className="tabular-nums">
          {m.date === null ? null : listTime(new Date(m.date), now, fmt)}
        </Text>
      </Rigid>
    </Line>
  );
  const files = <MessageFiles threadId={threadId} message={m} />;
  return (
    <Stack gap="none" className="border-t border-border">
      {line}
      {m.attachments.some((a) => !a.inline) ? (
        <Inset b="smd">
          {/* The avatar's width, so the files line up with the name. */}
          <Line className="gap-smd">
            <Rigid aria-hidden className="w-4.5" />
            <Fill>{files}</Fill>
          </Line>
        </Inset>
      ) : null}
    </Stack>
  );
}

/**
 * One message open: who, to whom, when, its body and its files. The thread
 * draws each open message with it, and the attachment pane an attached
 * message (a forwarded mail) — so a message reads the same wherever it is.
 * Wrap it in an `ImageGallery` (its image files step through it).
 */
export function OpenMessage({
  threadId,
  message: m,
  now,
  onFold,
}: {
  threadId: string;
  message: ReaderMessage;
  now: Date;
  /** Folds it back to a line; absent for a message that stays open. */
  onFold: (() => void) | undefined;
}): ReactNode {
  const fmt = useDateFormatter();
  const to = [...m.to, ...m.cc].map(fullName).join(", ");
  const header = (
    <Line className="w-full gap-smd">
      <Avatar who={m.from} large />
      <Fill>
        <Stack gap="none">
          <Text variant="label" className="truncate font-semibold">
            {m.from === null ? "(unknown sender)" : fullName(m.from)}
          </Text>
          <Text variant="caption" tone="faint" className="truncate">
            {to === "" ? "" : `to ${to}`}
          </Text>
        </Stack>
      </Fill>
      {m.date === null ? null : (
        <Rigid>
          <Text
            variant="caption"
            tone="faint"
            className="tabular-nums"
            title={fmt.numeric(new Date(m.date), { time: true, seconds: true })}
          >
            {listTime(new Date(m.date), now, fmt)}
          </Text>
        </Rigid>
      )}
    </Line>
  );
  return (
    <Inset
      t="md"
      b="xs"
      className="border-t border-border first:border-t-0"
      data-mail-message={m.id}
    >
      <Stack gap="md">
        {onFold === undefined ? (
          header
        ) : (
          <button type="button" onClick={onFold} className="text-left">
            {header}
          </button>
        )}
        <MessageBody threadId={threadId} message={m} />
        {m.unknownCharset !== null ? (
          <Text variant="caption" tone="faint">
            This message declares the charset “{m.unknownCharset}”, which can’t
            be decoded here: some characters may show wrong.
          </Text>
        ) : null}
        <MessageFiles threadId={threadId} message={m} />
      </Stack>
    </Inset>
  );
}

/**
 * A message's files (its non-inline attachments) as chips, or nothing when it
 * has none — drawn under an open message and under a folded one alike, so a
 * file stays one click away without opening the message.
 */
function MessageFiles({
  threadId,
  message: m,
}: {
  threadId: string;
  message: ReaderMessage;
}): ReactNode {
  const files = m.attachments.filter((a) => !a.inline);
  if (files.length === 0) return null;
  return (
    <Cluster gap="xsm">
      {files.map((a) => (
        <AttachmentChip
          key={a.partId}
          threadId={threadId}
          messageId={m.id}
          attachment={a}
        />
      ))}
    </Cluster>
  );
}

/** The page's origin never changes: nothing to subscribe to. */
const noChange = () => () => {};

function MessageBody({
  threadId,
  message: m,
}: {
  threadId: string;
  message: ReaderMessage;
}): ReactNode {
  // The page's own server — the body's rewritten paths resolve against it,
  // and the frame's policy names it — read once mounted (a page has one).
  // Under a transport no URL reaches (an in-browser server) the frame loads
  // nothing by URL: its policy admits `data:` images only.
  const servesUrls = useTransport().servesUrls;
  const origin = useSyncExternalStore(
    noChange,
    () => window.location.origin,
    () => null,
  );
  const images = useInlineImageSrcs(threadId, m.id, m.inlineImages);
  const doc = useMemo(
    () =>
      m.html === null || origin === null || images.kind === "loading"
        ? null
        : mailFrameDocument(
            withInlineImages(
              m.html,
              images.kind === "ready" ? images.srcs : null,
              m.inlineImages.length,
            ),
            servesUrls ? origin : null,
          ),
    [m.html, m.inlineImages.length, origin, images, servesUrls],
  );
  if (m.html !== null && doc === null) {
    return <Loading label="Loading the message…" />;
  }
  if (doc !== null) {
    return (
      <Stack gap="xs">
        <InlineFrame
          title={m.subject === "" ? "Message" : m.subject}
          html={doc}
          fit
          scheme="light"
          allow={["popups", "popups-to-escape-sandbox"]}
          className="block w-full rounded-md border-0 bg-white"
        />
        {images.kind === "error" ? (
          <Text variant="caption" tone="faint">
            This message’s images couldn’t be loaded: {images.message}
          </Text>
        ) : null}
      </Stack>
    );
  }
  if (m.text === null || m.text.trim() === "") {
    return (
      <Text variant="body" tone="faint">
        (This message has no text.)
      </Text>
    );
  }
  return (
    <Text
      variant="body"
      className="max-w-[66ch] whitespace-pre-wrap [overflow-wrap:anywhere]"
    >
      {m.text}
    </Text>
  );
}

/**
 * A file of a message, opened in the app: an image as a thumbnail chip (the
 * image viewer, the thread's images one gallery), an attached message (a
 * forwarded mail) or a file the file viewer previews (PDF, media, text,
 * markdown, HTML…) as a chip opening it in the attachment pane beside the
 * thread, anything else as a download — each with a Download beside it.
 */
function AttachmentChip({
  threadId,
  messageId,
  attachment: a,
}: {
  threadId: string;
  messageId: string;
  attachment: ReaderAttachment;
}): ReactNode {
  const name = attachmentName(a);
  const file = attachmentFile(threadId, messageId, a);
  const inPane = useOpensInPane(file, a);
  // An element's own load: the path on the page's server, a blob URL of the
  // bytes on an in-browser one (which no URL reaches).
  const save = useAssetSrc(
    assetPath(
      mailAttachment,
      { threadId, messageId, partId: a.partId },
      { download: "1" },
    ),
  );
  const openPane = useOpenPane();
  if (save.kind === "loading") {
    return (
      <Text variant="caption" tone="faint">
        {name}…
      </Text>
    );
  }
  if (save.kind !== "ready") {
    return (
      <Text variant="caption" tone="faint">
        {name} ({save.message})
      </Text>
    );
  }
  const title = `${name} · ${formatFileSize(a.size)}`;
  const label = (
    <>
      <Icon icon={attachIcon} className="size-3.5" />
      <span className="max-w-56 truncate">{name}</span>
      <span className="text-faint-foreground">{formatFileSize(a.size)}</span>
    </>
  );
  const chipClass = cn(buttonVariants({ variant: "outline" }), "gap-xsm");
  let open: ReactNode;
  if (opensInImageViewer(a)) {
    open = (
      <AssetThumbnail
        asset={file.asset}
        size="chip"
        image={{ name, sourceLabel: "Attached" }}
      />
    );
  } else if (inPane) {
    open = (
      <button
        type="button"
        className={chipClass}
        title={title}
        {...openPane.link(
          mailAttachmentPane,
          { threadId, messageId, partId: a.partId },
          { mode: "push" },
        )}
      >
        {label}
      </button>
    );
  } else {
    // Nothing here shows it: the chip itself saves it.
    open = (
      <a href={save.src} download={name} className={chipClass} title={title}>
        {label}
      </a>
    );
  }
  return (
    <Line className="gap-2xs">
      {open}
      <a
        href={save.src}
        download={name}
        className={buttonVariants({ variant: "ghost", size: "icon" })}
        aria-label={`Download ${name}`}
        title={`Download ${name}`}
      >
        <Icon icon={downloadIcon} className="size-3.5" />
      </a>
    </Line>
  );
}
