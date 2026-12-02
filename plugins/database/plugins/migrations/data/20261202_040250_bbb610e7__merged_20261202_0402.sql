-- singularity:snapshot id=fe174900-ac7b-46f3-82bb-998190341710 parents=3dc15678-0408-45db-9f24-edafaf377919
-- singularity:supersedes 45ba7391
-- singularity:phase expand
CREATE TABLE "mail_sort_corrections" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"message_id" text NOT NULL,
	"sender_key" text,
	"from_bundle" text,
	"from_needs" boolean,
	"to_bundle" text NOT NULL,
	"to_needs" boolean NOT NULL,
	"always" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX "mail_sort_corrections_sender_idx" ON "mail_sort_corrections" USING btree ("account_id","sender_key");
-- singularity:phase contract
-- singularity:claims
