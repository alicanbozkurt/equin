-- singularity:snapshot id=084a549a-a2ac-45c7-a73b-a78233d3492a parents=fe174900-ac7b-46f3-82bb-998190341710
-- singularity:supersedes 84f70462
-- singularity:phase expand
CREATE TABLE "mail_given_sorts" (
	"account_id" text NOT NULL,
	"message_id" text NOT NULL,
	"bundle" text NOT NULL,
	"needs" boolean NOT NULL,
	"fact" jsonb,
	"links" jsonb NOT NULL,
	CONSTRAINT "mail_given_sorts_account_id_message_id_pk" PRIMARY KEY("account_id","message_id")
);
ALTER TABLE "mail_local_messages" ADD COLUMN "list_headers" jsonb;
-- singularity:phase contract
-- singularity:claims
