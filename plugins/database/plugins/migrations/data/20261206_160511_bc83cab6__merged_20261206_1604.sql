-- singularity:snapshot id=124703f4-8b4f-4fa6-9f4d-2d4468bb54a0 parents=ef10d657-ac09-4986-ae12-1acce7a908e8
-- singularity:supersedes 3490fb35 46a0ccc6
-- singularity:phase expand
CREATE TABLE "restart_cost_days_filed" (
	"day" text PRIMARY KEY NOT NULL,
	"filed_at" timestamp with time zone NOT NULL
);
CREATE TABLE "restart_cost_ops" (
	"boot" text NOT NULL,
	"source" text NOT NULL,
	"op" text NOT NULL,
	"count" integer NOT NULL,
	"total_ms" double precision NOT NULL,
	"max_ms" double precision NOT NULL,
	"calls" integer NOT NULL,
	"split_ms" double precision NOT NULL,
	"cpu_ms" double precision NOT NULL,
	"stalled_ms" double precision NOT NULL,
	"db_ms" double precision NOT NULL,
	"io_ms" double precision NOT NULL,
	"other_awaited_ms" double precision NOT NULL,
	"queued" boolean NOT NULL,
	"sample" text NOT NULL,
	"last_at" timestamp with time zone NOT NULL,
	CONSTRAINT "restart_cost_ops_boot_source_op_pk" PRIMARY KEY("boot","source","op")
);
CREATE TABLE "restart_cost_restarts" (
	"boot" text PRIMARY KEY NOT NULL,
	"ready_at" timestamp with time zone NOT NULL,
	"commit" text,
	"replayed" boolean NOT NULL
);
CREATE INDEX "restart_cost_ops_last_idx" ON "restart_cost_ops" USING btree ("last_at");
CREATE INDEX "restart_cost_restarts_ready_idx" ON "restart_cost_restarts" USING btree ("ready_at");
-- singularity:phase contract
-- singularity:claims
