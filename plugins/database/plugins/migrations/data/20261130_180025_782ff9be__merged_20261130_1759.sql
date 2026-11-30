-- singularity:snapshot id=43715129-c2b9-4cbf-b884-65eff97389fc parents=14c9c992-cad0-4c85-8502-f2b00bd4bfa0
-- singularity:supersedes f716a435
-- singularity:supersedes f716a435 <- ae4819a7
-- singularity:phase expand
CREATE TABLE "site_subscribers" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"email" text NOT NULL,
	"source" text NOT NULL,
	"host" text NOT NULL,
	"page" text NOT NULL,
	"ip_hash" text,
	"verdict" text NOT NULL,
	"spam_reason" text,
	"unsubscribe_token" text,
	"unsubscribed_at" timestamp with time zone
);
CREATE TABLE "visitor_guard_salt" (
	"name" text PRIMARY KEY NOT NULL,
	"salt" text NOT NULL
);
CREATE INDEX "site_subscribers_ip_hash_created_at_idx" ON "site_subscribers" USING btree ("ip_hash","created_at");
CREATE INDEX "site_subscribers_created_at_idx" ON "site_subscribers" USING btree ("created_at");
-- singularity:phase contract
DROP TABLE "site_messages_salt" CASCADE;
CREATE UNIQUE INDEX "site_subscribers_email_accepted_idx" ON "site_subscribers" USING btree ("email") WHERE verdict = 'accepted';
-- singularity:claims
