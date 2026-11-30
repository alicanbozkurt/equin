import { attachmentType } from "./attachment-type";

// A message attached to another (a forwarded mail: `message/rfc822`, an
// `.eml`) is addressed as a message of its own: `<outer message>~<part>` —
// the message whose bytes are part `<part>` of message `<outer message>`,
// nested as deep as the mail is (`m~2~1`). So everything a reader reaches by
// (thread, message, part) — the message's body, its inline images, its own
// files — reaches an attached one the same way, through the same routes. Its
// own parts are numbered by their order in it (`0`, `1`, …).

/** Joins an outer message id and the part holding an attached message. */
const SEPARATOR = "~";

/** The id an attached message is read by: part `partId` of message `messageId`. */
export function attachedMessageId(messageId: string, partId: string): string {
  if (partId.includes(SEPARATOR)) {
    throw new Error(`a part id holds "${SEPARATOR}": ${partId}`);
  }
  return `${messageId}${SEPARATOR}${partId}`;
}

/**
 * Where an attached message's bytes are — the message and the part holding
 * it — or null for a message of the thread itself.
 */
export function attachedMessageParent(
  messageId: string,
): { messageId: string; partId: string } | null {
  const at = messageId.lastIndexOf(SEPARATOR);
  if (at < 0) return null;
  return { messageId: messageId.slice(0, at), partId: messageId.slice(at + 1) };
}

/** Whether a provider's message id can be read as one of the thread's own (never an attached one's). */
export function assertThreadMessageId(messageId: string): void {
  if (messageId.includes(SEPARATOR)) {
    throw new Error(
      `a provider message id holds "${SEPARATOR}", which addresses an attached message: ${messageId}`,
    );
  }
}

/** Whether a file of a message is itself a message (a forwarded mail), read as one. */
export function isAttachedMessage(a: {
  mimeType: string;
  filename: string;
}): boolean {
  return /^message\/rfc822$/i.test(attachmentType(a).trim());
}
