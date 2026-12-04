-- singularity:snapshot id=99c61874-d95f-4c29-9aed-f72a9001f50e parents=cbbfb4ed-ace9-4909-a435-bbef708ea75b
-- singularity:supersedes 50ce4643
-- singularity:phase expand
CREATE TABLE "mail_invites" (
	"account_id" text NOT NULL,
	"message_id" text NOT NULL,
	"sender_domain" text NOT NULL,
	"uid" text,
	"sequence" integer NOT NULL,
	"cancelled" boolean NOT NULL,
	"fact" jsonb,
	"sent_at" timestamp with time zone NOT NULL,
	CONSTRAINT "mail_invites_account_id_message_id_pk" PRIMARY KEY("account_id","message_id")
);
ALTER TABLE "mail_message_sorts" ADD COLUMN "fact_by" text;
CREATE INDEX "mail_invites_uid_idx" ON "mail_invites" USING btree ("account_id","sender_domain","uid");
-- singularity:phase contract
-- singularity:claims
