-- singularity:snapshot id=f0b0ac4f-616b-44cb-8d3f-45e0cc4c2410 parents=af41c745-c437-491a-8758-72936660a4e1
-- singularity:supersedes 65d12419
-- singularity:supersedes 65d12419 <- ca337e10
-- singularity:supersedes ca337e10 <- 2753bc99
-- singularity:supersedes 2753bc99 <- 83755ab4
-- singularity:phase expand
CREATE TABLE "mail_sort_check_draws" (
	"account_id" text PRIMARY KEY NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"pool" integer,
	"pool_read_at" timestamp with time zone,
	"picked_at" timestamp with time zone,
	"error" text
);
CREATE TABLE "mail_sort_check_pool" (
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"message_id" text,
	"from" text,
	"subject" text,
	"received_at" timestamp with time zone,
	"read_at" timestamp with time zone,
	"skipped" boolean DEFAULT false NOT NULL,
	CONSTRAINT "mail_sort_check_pool_account_id_thread_id_pk" PRIMARY KEY("account_id","thread_id")
);
CREATE TABLE "mail_sort_reviews" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"subject" text NOT NULL,
	"from" text NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	"stratum" text NOT NULL,
	"sort_bundle" text NOT NULL,
	"sort_needs" boolean NOT NULL,
	"sort_by" text NOT NULL,
	"sort_rule" text,
	"fact_text" text,
	"bundle" text,
	"needs" boolean,
	"fact_ok" boolean,
	"reviewed_at" timestamp with time zone,
	"drawn_at" timestamp with time zone NOT NULL,
	"fact" jsonb
);
-- singularity:phase contract
-- singularity:claims
