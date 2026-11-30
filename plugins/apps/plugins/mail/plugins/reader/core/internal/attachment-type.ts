import { contentTypeOf } from "@plugins/infra/plugins/paths/plugins/file-systems/core";

/** Types a sender writes when it does not know (or does not say) what a file is. */
const GENERIC_TYPES =
  /^(application\/octet-stream|binary\/octet-stream|application\/x-download|application\/force-download)?$/i;

/**
 * What an attachment is, as the reader serves and opens it: its declared type,
 * or — when the sender declared none or a generic one (many clients send a PDF
 * as `application/octet-stream`) — the type its file name says. The attachment
 * route serves by it and the reader's chip chooses by it, so the two agree.
 */
export function attachmentType(a: {
  mimeType: string;
  filename: string;
}): string {
  return GENERIC_TYPES.test(a.mimeType.trim())
    ? contentTypeOf(a.filename)
    : a.mimeType;
}
