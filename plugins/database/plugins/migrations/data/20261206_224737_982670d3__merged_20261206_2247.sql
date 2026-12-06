-- singularity:snapshot id=f038cdda-04b0-45ec-9fa2-4814e706a172 parents=cdd4c996-dcc5-4335-8a8c-98c62e714d5c
-- singularity:supersedes 5ddf183a
-- singularity:supersedes 5ddf183a <- bed3424b
-- singularity:phase expand
CREATE TABLE "http_refusal_hours" (
	"key" text NOT NULL,
	"hour" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "http_refusal_hours_key_hour_pk" PRIMARY KEY("key","hour")
);
CREATE TABLE "http_refusal_keys" (
	"key" text PRIMARY KEY NOT NULL,
	"route" text NOT NULL,
	"status" integer NOT NULL,
	"kind" text,
	"first_seen" timestamp with time zone NOT NULL,
	"last_seen" timestamp with time zone NOT NULL,
	"episode_until" timestamp with time zone
);
-- singularity:phase contract
-- singularity:claims
