-- singularity:snapshot id=6f95c8e8-0e58-4452-a287-04135944befd parents=ebb280f6-8cb7-457e-b455-856c964d8b1c
-- singularity:supersedes 068d4c59
-- singularity:phase expand
ALTER TABLE "mail_message_sorts" ADD COLUMN "queued_at" timestamp with time zone;
ALTER TABLE "mail_message_sorts" ADD COLUMN "attempts" integer DEFAULT 0 NOT NULL;
ALTER TABLE "mail_message_sorts" ADD COLUMN "error" text;
ALTER TABLE "mail_message_sorts" ADD COLUMN "model" text;
ALTER TABLE "mail_message_sorts" ADD COLUMN "kind" text;
ALTER TABLE "mail_message_sorts" ADD COLUMN "fact" jsonb;
ALTER TABLE "mail_message_sorts" ADD COLUMN "links" jsonb;
ALTER TABLE "mail_message_sorts" ADD COLUMN "needs_until" timestamp with time zone;
CREATE INDEX "mail_message_sorts_queue_idx" ON "mail_message_sorts" USING btree ("state","queued_at");
-- singularity:phase contract
-- singularity:claims
