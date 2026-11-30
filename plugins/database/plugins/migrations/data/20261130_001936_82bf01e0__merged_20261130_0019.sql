-- singularity:snapshot id=84fdbcb0-08b8-4e4d-99a1-8de2650514a6 parents=3bbbbd77-a65d-4af3-bd27-9611843db0f3
-- singularity:supersedes 5266e87f
-- singularity:phase expand
CREATE TABLE "mail_thread_enrichments" (
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"enricher" text NOT NULL,
	"message_ids" jsonb NOT NULL,
	"data" jsonb NOT NULL,
	"settles" jsonb NOT NULL,
	"enriched_at" timestamp with time zone NOT NULL,
	CONSTRAINT "mail_thread_enrichments_account_id_thread_id_enricher_pk" PRIMARY KEY("account_id","thread_id","enricher")
);
-- singularity:phase contract
ALTER TABLE "mail_thread_enrichments" ADD CONSTRAINT "mail_thread_enrichments_account_id_thread_id_mail_threads_account_id_thread_id_fk" FOREIGN KEY ("account_id","thread_id") REFERENCES "public"."mail_threads"("account_id","thread_id") ON DELETE cascade ON UPDATE no action;
-- singularity:claims
