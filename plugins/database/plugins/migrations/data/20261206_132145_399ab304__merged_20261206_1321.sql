-- singularity:snapshot id=c319a5dc-9121-436b-9291-172bdd4b9e49 parents=e7f750d3-f4ec-4ae8-9516-c54fbca63e83
-- singularity:supersedes a08e51dd
-- singularity:phase expand
CREATE TABLE "mail_avatar_contacts" (
	"address" text PRIMARY KEY NOT NULL,
	"photo_url" text NOT NULL
);
CREATE TABLE "mail_avatar_domains" (
	"domain" text PRIMARY KEY NOT NULL,
	"attachment_id" text,
	"logo_url" text,
	"checked_at" timestamp with time zone NOT NULL
);
CREATE TABLE "mail_avatar_sync" (
	"sync" text PRIMARY KEY NOT NULL,
	"outcome" text NOT NULL,
	"at" timestamp with time zone NOT NULL
);
CREATE TABLE "mail_avatars" (
	"id" text PRIMARY KEY NOT NULL,
	"attachment_id" text,
	"source" text,
	"checked_at" timestamp with time zone,
	"source_url" text
);
CREATE TABLE "mail_avatars_attachments" (
	"owner_id" text NOT NULL,
	"attachment_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_avatars_attachments_owner_id_attachment_id_pk" PRIMARY KEY("owner_id","attachment_id")
);
CREATE INDEX "mail_avatars_pending_idx" ON "mail_avatars" USING btree ("checked_at");
-- singularity:phase contract
ALTER TABLE "mail_avatars_attachments" ADD CONSTRAINT "mail_avatars_attachments_owner_id_mail_avatars_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."mail_avatars"("id") ON DELETE cascade ON UPDATE cascade;
ALTER TABLE "mail_avatars_attachments" ADD CONSTRAINT "mail_avatars_attachments_attachment_id_attachments_id_fk" FOREIGN KEY ("attachment_id") REFERENCES "public"."attachments"("id") ON DELETE cascade ON UPDATE cascade;
-- singularity:claims
