-- singularity:snapshot id=282cbb02-7bff-472b-a471-636a8c9b1457 parents=debf0f5b-98e8-46eb-9468-4896e2e87324
-- singularity:supersedes b1be3969
-- singularity:phase expand
ALTER TABLE "mail_local_messages" ADD COLUMN "sender_name" text;
ALTER TABLE "mail_local_messages" ADD COLUMN "sender_address" text;
ALTER TABLE "mail_local_messages" ADD COLUMN "signed_by" jsonb DEFAULT '[]'::jsonb NOT NULL;
-- singularity:phase contract
-- singularity:claims
