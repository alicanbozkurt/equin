-- singularity:snapshot id=dc7463c0-383b-4462-9a26-450659050063 parents=e1c3b386-5511-4f9f-858a-d970bcc84c0c
-- singularity:supersedes a62acf17
-- singularity:supersedes a62acf17 <- 614062e6
-- singularity:phase expand
CREATE TABLE "mail_sender_opens" (
	"account_id" text NOT NULL,
	"message_id" text NOT NULL,
	"sender_key" text NOT NULL,
	"unread" boolean NOT NULL,
	CONSTRAINT "mail_sender_opens_account_id_message_id_pk" PRIMARY KEY("account_id","message_id")
);
CREATE TABLE "mail_unsubscribes" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"sender_key" text NOT NULL,
	"thread_id" text NOT NULL,
	"message_id" text NOT NULL,
	"via" text NOT NULL,
	"target" text NOT NULL,
	"state" text NOT NULL,
	"run_at" timestamp with time zone NOT NULL,
	"send_attempt" text,
	"done_at" timestamp with time zone,
	"error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE INDEX "mail_sender_opens_sender_idx" ON "mail_sender_opens" USING btree ("account_id","sender_key");
CREATE INDEX "mail_unsubscribes_sender_idx" ON "mail_unsubscribes" USING btree ("account_id","sender_key","created_at");
-- singularity:phase contract
CREATE UNIQUE INDEX "mail_unsubscribes_in_flight_idx" ON "mail_unsubscribes" USING btree ("account_id","sender_key") WHERE "mail_unsubscribes"."state" in ('queued', 'sending');
-- singularity:claims
