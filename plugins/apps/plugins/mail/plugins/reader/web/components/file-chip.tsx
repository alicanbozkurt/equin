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
 * A link: inside a list row it must sit in a `RowIsland` of a row whose body
 * holds controls (`bodyControls`), never inside the row's own link.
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
  // A real link: the list draws the row's body beside the row's own link
  // (`bodyControls`, the chip in a `RowIsland`), so it nests in nothing and
  // every gesture is the browser's own (click and ⌘-click open a tab,
  // middle-click a background one).
  return (
    <a
      href={open.src}
      target="_blank"
      rel="noopener"
      className="rounded-sm hover:text-foreground hover:underline focus-ring"
      title={`Open ${name} · ${formatFileSize(size)}`}
    >
      {inner}
    </a>
  );
}
