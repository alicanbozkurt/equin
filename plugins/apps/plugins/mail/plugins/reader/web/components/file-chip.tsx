import type { ReactNode } from "react";
import { assetPath } from "@plugins/infra/plugins/endpoints/core";
import { useAssetSrc } from "@plugins/infra/plugins/endpoints/web";
import { Line } from "@plugins/primitives/plugins/css/plugins/line/web";
import { cn } from "@plugins/primitives/plugins/css/plugins/ui-kit/web";
import { rigidClass } from "@plugins/primitives/plugins/css/plugins/rigid/web";
import { Text } from "@plugins/primitives/plugins/css/plugins/text/web";
import {
  paneColumn,
  useOpenPane,
  type PaneColumn,
} from "@plugins/primitives/plugins/pane/web";
import { symbol } from "@plugins/ui/plugins/icons/core";
import { Icon } from "@plugins/ui/plugins/icons/web";
import { mailAttachment, type ReaderAttachment } from "../../core";
import {
  attachmentFile,
  attachmentName,
  formatFileSize,
  useOpensInPane,
} from "../internal/attachment-file";
import { mailAttachmentPane } from "../panes";

const attachIcon = symbol("attach-file");

/**
 * One file of a thread as a list row names it (the prototype's `.tagc`): the
 * paperclip and the file name. It opens as the reader's chip opens the same
 * file (`useOpensInPane`): a file the viewer shows (or an attached message) in
 * the attachment pane, beside `thread` — the thread the row opens — and
 * anything else downloaded. Inside a list row it must sit in a `RowIsland` of
 * a row whose body holds controls (`bodyControls`), never inside the row's own
 * link.
 */
export function MailFileChip({
  threadId,
  attachment: a,
  thread,
}: {
  threadId: string;
  attachment: Pick<
    ReaderAttachment,
    "partId" | "filename" | "mimeType" | "size"
  > & { messageId: string };
  /** The column the attachment pane opens beside: the row's thread. */
  thread: PaneColumn;
}): ReactNode {
  const params = { threadId, messageId: a.messageId, partId: a.partId };
  const inPane = useOpensInPane(attachmentFile(threadId, a.messageId, a), a);
  const save = useAssetSrc(
    assetPath(mailAttachment, params, { download: "1" }),
  );
  const openPane = useOpenPane();
  const name = attachmentName(a);
  const title = `${name} · ${formatFileSize(a.size)}`;
  // The prototype's `.tagc`: 13px clip, 5px gap, 12px text, ≤ 170px.
  const inner = (
    <Line className="max-w-[10.625rem] gap-xsm text-muted-foreground">
      <Icon icon={attachIcon} className={cn("size-3.5", rigidClass())} />
      <Text variant="caption" className="truncate">
        {name}
      </Text>
    </Line>
  );
  const chipClass =
    "rounded-sm hover:text-foreground hover:underline focus-ring";
  if (inPane) {
    // The thread and the file beside it, as opening the thread and then its
    // chip in the reader lands (⌘/middle-click: that route in a new tab).
    return (
      <button
        type="button"
        className={chipClass}
        title={`Open ${title}`}
        {...openPane.columnsLink(
          [thread, paneColumn(mailAttachmentPane, params)],
          { mode: "root" },
        )}
      >
        {inner}
      </button>
    );
  }
  if (save.kind !== "ready") {
    return (
      <span
        title={save.kind === "loading" ? name : `${name} (${save.message})`}
      >
        {inner}
      </span>
    );
  }
  // Nothing here shows it: the chip itself saves it.
  return (
    <a
      href={save.src}
      download={name}
      className={chipClass}
      title={`Download ${title}`}
    >
      {inner}
    </a>
  );
}
