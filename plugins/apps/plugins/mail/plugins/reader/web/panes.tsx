import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useLive } from "@plugins/network/plugins/live/web";
import {
  foldResource,
  ResourceErrorInline,
} from "@plugins/network/plugins/live/plugins/live-state/web";
import {
  defineRoute,
  Pane,
  PaneChrome,
  PaneMessage,
} from "@plugins/primitives/plugins/pane/web";
import {
  FileContent,
  FileExpandButton,
  FileTabs,
  useFileRenderers,
  type FileRenderersHandle,
} from "@plugins/primitives/plugins/file-viewer/web";
import { Placeholder } from "@plugins/primitives/plugins/css/plugins/placeholder/web";
import { Loading } from "@plugins/primitives/plugins/loading/web";
import { mailApp } from "@plugins/apps/plugins/mail/plugins/shell/core";
import { mailThread, type ReaderAttachment, type ReaderThread } from "../core";
import { attachmentFile, attachmentName } from "./internal/attachment-file";

/**
 * One file of a message in the file viewer, beside the thread:
 * `/mail/attachment/<thread>/<message>/<part>`. Its whole address is its own (no
 * parent route): it reads the thread for the file's name and opens the
 * attachment route's bytes as an endpoint-served file (a stranger's: nothing
 * in it runs). The renderer tabs sit in the pane's header.
 */
export const mailAttachmentPane = Pane.define({
  route: defineRoute({
    id: "mail-attachment",
    segment: "attachment/:threadId/:messageId/:partId",
  }),
  app: mailApp,
  useResolve: false,
  title: { useText: useAttachmentTitle, fallback: "Attachment" },
  component: MailAttachmentPaneView,
});

type AttachmentParams = {
  threadId: string;
  messageId: string;
  partId: string;
};

/** The file `params` names in a thread as read (`null`: not in it any more). */
function findAttachment(
  thread: ReaderThread,
  { messageId, partId }: AttachmentParams,
): ReaderAttachment | null {
  return (
    thread.messages
      .find((m) => m.id === messageId)
      ?.attachments.find((a) => a.partId === partId) ?? null
  );
}

function useAttachmentTitle(params: AttachmentParams): string | undefined {
  const read = useLive(mailThread, { id: params.threadId });
  // Unknown until the thread is read (or when it cannot be): the pane's own
  // body says which; the title waits.
  return foldResource(read, {
    loading: () => undefined,
    error: () => undefined,
    ready: (thread) => {
      const attachment = findAttachment(thread, params);
      return attachment === null ? undefined : attachmentName(attachment);
    },
  });
}

/** The body's renderer tabs, handed to the header item (`null`: no file yet). */
const RenderersContext = createContext<FileRenderersHandle | null>(null);

/** The active renderer's Expand, then the renderer tabs — a header item. */
export function MailAttachmentTabs(): ReactNode {
  const renderers = useContext(RenderersContext);
  if (renderers === null) return null;
  return (
    <>
      <FileExpandButton renderers={renderers} />
      <FileTabs {...renderers} />
    </>
  );
}

function MailAttachmentPaneView() {
  const params = mailAttachmentPane.useParams();
  const read = useLive(mailThread, { id: params.threadId });
  let body: ReactNode;
  switch (read.status) {
    case "loading":
      body = <Loading />;
      break;
    case "error":
      body = (
        <ResourceErrorInline
          variant="block"
          subject="this message"
          error={read.error}
          refetch={read.refetch}
        />
      );
      break;
    case "ready": {
      const attachment = findAttachment(read.data, params);
      if (attachment !== null) {
        return (
          <AttachmentViewer
            threadId={params.threadId}
            messageId={params.messageId}
            attachment={attachment}
          />
        );
      }
      body = <Placeholder>This file is no longer in the message.</Placeholder>;
      break;
    }
  }
  return (
    <PaneChrome pane={mailAttachmentPane}>
      <PaneMessage>{body}</PaneMessage>
    </PaneChrome>
  );
}

function AttachmentViewer({
  threadId,
  messageId,
  attachment,
}: {
  threadId: string;
  messageId: string;
  attachment: ReaderAttachment;
}): ReactNode {
  const file = useMemo(
    () => attachmentFile(threadId, messageId, attachment),
    [threadId, messageId, attachment],
  );
  const renderers = useFileRenderers({ file });
  return (
    <RenderersContext.Provider value={renderers}>
      <PaneChrome pane={mailAttachmentPane}>
        <FileContent file={file} renderers={renderers} />
      </PaneChrome>
    </RenderersContext.Provider>
  );
}
