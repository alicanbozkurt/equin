import type { ReactNode } from "react";
import { assetPath } from "@plugins/infra/plugins/endpoints/core";
import { useAssetSrc } from "@plugins/infra/plugins/endpoints/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { mailAttachment } from "../../core";

const attachIcon = symbol("attach-file");

/** A size as a person reads it (`12 KB`, `1.4 MB`). */
export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * One file of a thread as a list row names it (the prototype's `.tagc`): the
 * paperclip and the file name, opened in a tab as the reader's chip opens it
 * (`mailAttachment`; the browser shows a type it can, downloads the rest).
 * Every gesture opens the file, never the row under it.
 */
export function MailFileChip({
  threadId,
  messageId,
  partId,
  filename,
  size,
}: {
  threadId: string;
  messageId: string;
  partId: string;
  filename: string;
  size: number;
}): ReactNode {
  const open = useAssetSrc(
    assetPath(mailAttachment, { threadId, messageId, partId }, {}),
  );
  const name = filename === "" ? "Attachment" : filename;
  // The prototype's `.tagc`: 13px clip, 5px gap, 12px text, ≤ 170px.
  const inner = (
    <Line className="max-w-[10.625rem] gap-xsm text-muted-foreground">
      <Icon icon={attachIcon} className={cn("size-3.5", rigidClass())} />
      <Text variant="caption" className="truncate">
        {name}
      </Text>
    </Line>
  );
  if (open.kind !== "ready") {
    return (
      <span
        title={open.kind === "loading" ? name : `${name} (${open.message})`}
      >
        {inner}
      </span>
    );
  }
  // Not an <a>: a list row's body sits INSIDE the row's own link or button
  // (`Row`'s split path has no slot for an interactive sibling), and a link
  // in a link is invalid DOM. Every gesture on the chip stops at it — click,
  // middle click, the press that starts either, Enter / Space — so the row
  // never opens the thread instead, and the file opens in a tab as the
  // reader's chip opens it.
  const openFile = () => {
    window.open(open.src, "_blank", "noopener");
  };
  return (
    <span
      role="link"
      tabIndex={0}
      className="cursor-pointer hover:text-foreground hover:underline"
      title={`Open ${name} · ${formatFileSize(size)}`}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        openFile();
      }}
      onAuxClick={(e) => {
        e.stopPropagation();
        e.preventDefault();
        if (e.button === 1) openFile();
      }}
      onKeyDown={(e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        e.stopPropagation();
        e.preventDefault();
        openFile();
      }}
    >
      {inner}
    </span>
  );
}
