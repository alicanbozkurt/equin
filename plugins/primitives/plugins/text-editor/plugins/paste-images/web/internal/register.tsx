import { registerTokenFamily } from "@plugins/primitives/plugins/text-editor/plugins/token-extension/web";
import { imageWebNode } from "./image-node";
import { fileWebNode } from "./file-node";
import {
  ATTACHMENT_FILE_MARKDOWN_RE,
  ATTACHMENT_IMAGE_MARKDOWN_RE,
} from "./markdown";
import { AttachmentThumbnail } from "../components/attachment-thumbnail";
import { AttachmentFileChip } from "../components/attachment-file-chip";

// Side-effect: teach the text editor and every read surface about attachments
// — an image as a thumbnail, any other file as a chip. The token formats and
// the fields they carry are declared once in `core/node.ts`, so the markdown
// this writes and the markdown it reads back cannot disagree.
registerTokenFamily({
  id: "paste-image",
  node: imageWebNode,
  pattern: ATTACHMENT_IMAGE_MARKDOWN_RE,
  read: {
    kind: "token",
    layout: "inline",
    render: ({ attachmentId, alt }) => (
      <AttachmentThumbnail attachmentId={attachmentId} alt={alt} />
    ),
  },
});
registerTokenFamily({
  id: "attached-file",
  node: fileWebNode,
  pattern: ATTACHMENT_FILE_MARKDOWN_RE,
  read: {
    kind: "token",
    layout: "inline",
    render: ({ attachmentId, filename }) => (
      <AttachmentFileChip attachmentId={attachmentId} filename={filename} />
    ),
  },
});
