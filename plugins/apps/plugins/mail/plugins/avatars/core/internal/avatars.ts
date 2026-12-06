import { z } from "zod";
import {
  fieldsToZodObject,
  nullable,
  type FieldsRecord,
} from "@plugins/fields/core";
import { dateField } from "@plugins/fields/plugins/date/plugins/config/core";
import {
  enumTextField,
  textField,
} from "@plugins/fields/plugins/text/plugins/config/core";
import { defineEndpoint } from "@plugins/infra/plugins/endpoints/core";
import { entityRef } from "@plugins/infra/plugins/entities/core";
import { externalIdField } from "@plugins/ids/core";
import { liveCollection } from "@plugins/network/plugins/live/core";
import { compositeKey } from "@plugins/network/plugins/live/plugins/query-resource/core";
import {
  ATTACHMENT_LINKS_MAX,
  attachmentLinkFields,
} from "@plugins/infra/plugins/attachments/core";
import { cappedList } from "@plugins/packages/plugins/list-bound/core";

/**
 * Where a sender's picture comes from: the user's Google contacts (People
 * API — their contacts and "other contacts", the people they wrote to), or
 * the sender's domain's BIMI logo (DNS). A People photo always wins.
 */
export const MAIL_AVATAR_SOURCES = ["people", "bimi"] as const;
export type MailAvatarSource = (typeof MAIL_AVATAR_SOURCES)[number];

/** One sender address's picture, as Mail draws it. */
export const mailAvatarFields = {
  /** The sender's address, lowercased (`mailAvatarKey`). */
  id: externalIdField({
    reason:
      "a sender's email address (lowercased): named by the mail, not minted here",
  }),
  /** The picture's attachment; null: none (yet, while `checkedAt` is null). */
  attachmentId: nullable(textField()),
  source: nullable(enumTextField(MAIL_AVATAR_SOURCES, { label: "Source" })),
  /** When the address was last resolved; null: wanted, still to resolve. */
  checkedAt: nullable(dateField()),
} satisfies FieldsRecord;

/** The `mail_avatars` entity — one row per sender address Mail has shown. */
export const mailAvatarsEntityRef = entityRef("mail_avatars", mailAvatarFields);

export const MailAvatarSchema = fieldsToZodObject(mailAvatarFields);
export type MailAvatar = z.infer<typeof MailAvatarSchema>;

/**
 * A sender's picture, read by address (`useLive(mailAvatars, { id })`, the
 * id `mailAvatarKey(address)`): found with an attachment — the picture;
 * found with none and `checkedAt` set — checked, there is none; found with
 * `checkedAt` null — wanted, being resolved; not found — never asked for
 * (the browser asks with `wantMailAvatars`). Lookup-only: one row per
 * mounted avatar, never a list.
 */
export const mailAvatars = liveCollection("mail.avatars", {
  from: mailAvatarsEntityRef,
  carry: { pick: ["id", "attachmentId", "source", "checkedAt"] },
  id: "id",
});

/** The most addresses one want carries (the browser batches per frame). */
export const MAIL_AVATARS_WANT_MAX = 100;

/**
 * Asks for the pictures of addresses Mail is drawing and has no row for:
 * each is recorded as wanted and resolved in the background (the People
 * contacts index, else the domain's BIMI logo), its row pushed when done.
 * Answered once recorded. Desktop only: a host without the computer has no
 * Google connection nor a DNS reader, and keeps the initials.
 */
export const wantMailAvatars = defineEndpoint({
  route: "POST /api/mail/avatars/want",
  body: z.object({
    addresses: cappedList(z.string().min(3).max(320), {
      max: MAIL_AVATARS_WANT_MAX,
    }),
  }),
  needsMachine: { feature: "Sender pictures" },
});

/** The row id of an address: trimmed and lowercased (an address's case never matters to its mailbox in practice). */
export function mailAvatarKey(address: string): string {
  return address.trim().toLowerCase();
}

/** An address's domain (after its last `@`), or null for no address. */
export function addressDomainOf(address: string): string | null {
  const at = address.lastIndexOf("@");
  if (at < 1 || at === address.length - 1) return null;
  return address.slice(at + 1).toLowerCase();
}

/**
 * The `mail_avatars_attachments` link entity (built by
 * `Attachments.defineLink`): what keeps each address's picture from the
 * attachments' orphan sweep — a BIMI logo is linked to every address
 * drawing it.
 */
export const mailAvatarAttachmentLinksEntityRef = entityRef(
  "mail_avatars_attachments",
  attachmentLinkFields,
);

/** One address's picture link, as `attachments.by-owner` follows it (`ownerType: "mail_avatars"`). */
export const mailAvatarAttachmentLinks = liveCollection(
  "mail.avatar-attachment-links",
  {
    from: mailAvatarAttachmentLinksEntityRef,
    carry: { pick: ["ownerId", "attachmentId", "createdAt"] },
    baseExposures: false,
    id: compositeKey(["ownerId", "attachmentId"]),
    all: {
      by: ["ownerId"],
      orderBy: [["createdAt", "asc"]],
      max: ATTACHMENT_LINKS_MAX,
    },
  },
);
