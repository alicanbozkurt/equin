-- singularity:snapshot id=5bd97d4d-d3fb-4a0b-9618-c7d0a32c730a parents=99c61874-d95f-4c29-9aed-f72a9001f50e
-- singularity:supersedes b27f677e
-- singularity:supersedes b27f677e <- d8a1309e
-- singularity:phase expand
CREATE TABLE "main_write_watch" (
	"key" text PRIMARY KEY NOT NULL,
	"method" text NOT NULL,
	"route" text NOT NULL,
	"caller" text NOT NULL,
	"user_agent" text,
	"count" integer DEFAULT 0 NOT NULL,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_path" text NOT NULL
);
CREATE INDEX "main_write_watch_last_seen_at_idx" ON "main_write_watch" USING btree ("last_seen_at" DESC NULLS LAST,"key");
-- singularity:phase contract
-- singularity:claims
