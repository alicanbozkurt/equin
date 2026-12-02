-- singularity:snapshot id=443a5074-5ceb-47ce-8e9a-9938f6aea62e parents=55682151-0008-445e-ad1b-69c383a612a3
-- singularity:supersedes c42db0f9
-- singularity:phase expand
CREATE TABLE "job_planned_stops" (
	"pool_id" text PRIMARY KEY NOT NULL,
	"stopped_at" timestamp with time zone DEFAULT now() NOT NULL
);
-- singularity:phase contract
-- singularity:claims
