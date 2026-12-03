-- singularity:snapshot id=dfc78f27-d0ca-4be6-84eb-6143a4f57455 parents=282cbb02-7bff-472b-a471-636a8c9b1457
-- singularity:supersedes 41933635
-- singularity:phase expand
CREATE TABLE "claude_quota-available_triggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"job_with" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"one_shot" boolean DEFAULT true NOT NULL,
	"declared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
-- singularity:phase contract
-- singularity:claims
