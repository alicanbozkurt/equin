import type { PluginDefinition } from "@plugins/framework/plugins/web-sdk/core";
import { Pane } from "@plugins/primitives/plugins/pane/web";
import { mailAttachmentPane, MailAttachmentTabs } from "./panes";

export { ThreadReader } from "./components/thread-reader";
export { MailFileChip } from "./components/file-chip";

export default {
  description:
    "The Mail reader, web half: ThreadReader — one thread (mail.thread) as the reading pane draws it: the subject and message count, every message oldest first (the last and the unread open, the rest folded to a line), an HTML body in a fitted InlineFrame (an opaque origin, as tall as the message, under the mail policy: images only through this server's proxy and inline-part routes, no script of the body's, no form, frame or font load), a text body as text, each message's files: an image as a thumbnail chip opening the image viewer (the thread's images one gallery), a file the file viewer previews (PDF, media, text, markdown, HTML…) opening the attachment pane beside the thread (/mail/attachment/<thread>/<message>/<part>: the file viewer over the attachment route's bytes as an untrusted endpoint-served file, its renderer tabs in the header), anything else downloaded — each with a Download beside it. Opening marks nothing read. MailFileChip — one file as a list row names it (paperclip and name), opened as the reader's chip opens it (the attachment pane beside the row's thread, or a download).",
  contributions: [
    Pane.Register({ pane: mailAttachmentPane }),
    mailAttachmentPane.Actions({
      id: "renderer-tabs",
      component: MailAttachmentTabs,
    }),
  ],
  slots: { "mail-attachment": mailAttachmentPane },
} satisfies PluginDefinition;
