import { Attachments } from "@plugins/infra/plugins/attachments/server";
import { mailAvatarAttachmentLinksEntityRef } from "../../core";
import { _mailAvatars } from "./tables";

// Address ↔ picture: what keeps a picture from the orphan sweep. Set to the
// row's one attachment each time an address is resolved.
export const mailAvatarAttachments = Attachments.defineLink(
  _mailAvatars,
  mailAvatarAttachmentLinksEntityRef,
);
// Re-export the underlying pgTable so drizzle-kit's schema glob picks it up.
export const _mailAvatarAttachmentsTable = mailAvatarAttachments.table;
