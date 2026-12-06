-- singularity:snapshot id=ef10d657-ac09-4986-ae12-1acce7a908e8 parents=c319a5dc-9121-436b-9291-172bdd4b9e49
-- singularity:supersedes 4298eafb
-- singularity:supersedes 4298eafb <- 31eb351e
-- singularity:phase expand
CREATE TABLE "tasks_ext_thread_host" (
	"parent_id" text PRIMARY KEY NOT NULL,
	"side_chat_of" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
CREATE TABLE "decision_closed_triggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"job_with" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"one_shot" boolean DEFAULT true NOT NULL,
	"declared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"decision_id" text
);
CREATE INDEX "decision_closed_triggers_decisionId_idx" ON "decision_closed_triggers" USING btree ("decision_id") WHERE enabled;
-- singularity:phase contract
ALTER TABLE "tasks_ext_thread_host" ADD CONSTRAINT "tasks_ext_thread_host_parent_id_tasks_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE cascade;
-- singularity:claims
-- 20261206_130658__side_chat_of_backfill
