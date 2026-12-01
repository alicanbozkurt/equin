-- singularity:snapshot id=95abf019-e139-4160-affe-87ab96fb4e51 parents=47404380-ca17-4b81-a234-599377b87df1
-- singularity:supersedes c4c91597
-- singularity:supersedes c4c91597 <- e8a8e49d
-- singularity:phase expand
CREATE TABLE "test_case_timings" (
	"id" text PRIMARY KEY NOT NULL,
	"path" text NOT NULL,
	"case_id" text NOT NULL,
	"outcome" text NOT NULL,
	"duration_ms" double precision NOT NULL,
	"op_id" text NOT NULL,
	"digest" text NOT NULL,
	"ran_at" timestamp with time zone NOT NULL
);
CREATE TABLE "test_file_daily" (
	"id" text PRIMARY KEY NOT NULL,
	"path" text NOT NULL,
	"day" timestamp with time zone NOT NULL,
	"runs" integer NOT NULL,
	"passed" integer NOT NULL,
	"failed" integer NOT NULL,
	"min_ms" double precision,
	"max_ms" double precision,
	"sum_ms" integer
);
CREATE TABLE "test_health_samples" (
	"id" text PRIMARY KEY NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"files" integer NOT NULL,
	"passing" integer NOT NULL,
	"failing" integer NOT NULL,
	"flaky" integer NOT NULL,
	"stale" integer NOT NULL,
	"never" integer NOT NULL
);
ALTER TABLE "test_runs" ADD COLUMN "scope" text;
CREATE INDEX "test_case_timings_path_idx" ON "test_case_timings" USING btree ("path");
CREATE INDEX "test_file_daily_path_day_idx" ON "test_file_daily" USING btree ("path","day" DESC NULLS LAST);
CREATE INDEX "test_file_daily_day_idx" ON "test_file_daily" USING btree ("day");
CREATE INDEX "test_health_samples_at_idx" ON "test_health_samples" USING btree ("at" DESC NULLS LAST);
-- singularity:phase contract
-- singularity:claims
