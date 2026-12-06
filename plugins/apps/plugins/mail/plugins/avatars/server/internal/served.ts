import { serveCollection } from "@plugins/network/plugins/live/server";
import { Attachments } from "@plugins/infra/plugins/attachments/server";
import { mailAvatarAttachmentLinks, mailAvatars } from "../../core";
import { mailAvatarAttachments } from "./schema-attachments";
import { _mailAvatars } from "./tables";

// The lookup-only `mail.avatars:rows`, from `mail_avatars` (its wire columns
// by name; `source_url` stays on the server). The change feed routes a
// resolved row to its one address's readers.
const mailAvatarsServed = serveCollection(mailAvatars, { from: _mailAvatars });

const linksServed = serveCollection(mailAvatarAttachmentLinks, {
  from: mailAvatarAttachments.table,
});

export const mailAvatarsContributions = [
  ...mailAvatarsServed.declare,
  ...linksServed.declare,
  Attachments.Link({ link: mailAvatarAttachments, served: linksServed }),
];
