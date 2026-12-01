-- singularity:snapshot id=87f6ace1-33a8-4d35-8434-76438b435bd0 parents=661794a3-6b06-4109-9aa0-e726a5ad4298
-- singularity:supersedes 1f10d745
-- singularity:supersedes 1f10d745 <- 5202a4a7
-- singularity:phase expand
CREATE TABLE "site_mail_sends" (
	"id" text PRIMARY KEY NOT NULL,
	"purpose" text NOT NULL,
	"message_id" text,
	"created_at" timestamp with time zone NOT NULL,
	"send_state" text NOT NULL,
	"send_error" text,
	"sent_at" timestamp with time zone,
	"email_id" text,
	"delivery" text,
	"delivery_detail" text,
	"delivery_at" timestamp with time zone
);
CREATE TABLE "site_mail_canary_arrivals" (
	"send_id" text PRIMARY KEY NOT NULL,
	"mailbox" text NOT NULL,
	"seen_at" timestamp with time zone NOT NULL,
	"thread_id" text NOT NULL
);
CREATE TABLE "site_mail_flow_sends" (
	"deployment_id" text NOT NULL,
	"id" text NOT NULL,
	"purpose" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"send_state" text NOT NULL,
	"send_error" text,
	"sent_at" timestamp with time zone,
	"delivery" text,
	"delivery_detail" text,
	"delivery_at" timestamp with time zone,
	CONSTRAINT "site_mail_flow_sends_deployment_id_id_pk" PRIMARY KEY("deployment_id","id")
);
CREATE TABLE "site_mail_routing" (
	"domain" text PRIMARY KEY NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"mx" jsonb NOT NULL,
	"spf" boolean,
	"cloudflare" jsonb NOT NULL
);
ALTER TABLE "site_messages" ADD COLUMN "notify_delivery" text;
ALTER TABLE "site_messages" ADD COLUMN "notify_delivery_detail" text;
ALTER TABLE "site_messages" ADD COLUMN "notify_delivery_at" timestamp with time zone;
CREATE INDEX "site_mail_sends_created_at_idx" ON "site_mail_sends" USING btree ("created_at");
CREATE INDEX "site_mail_sends_message_id_idx" ON "site_mail_sends" USING btree ("message_id");
CREATE INDEX "site_mail_flow_sends_created_at_idx" ON "site_mail_flow_sends" USING btree ("created_at");
-- singularity:phase contract
CREATE UNIQUE INDEX "site_mail_sends_email_id_idx" ON "site_mail_sends" USING btree ("email_id");
-- singularity:claims
