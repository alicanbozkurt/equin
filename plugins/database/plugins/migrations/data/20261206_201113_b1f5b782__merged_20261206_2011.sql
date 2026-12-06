-- singularity:snapshot id=6fc77dd8-71c1-4a3e-b03f-ec04c7761a77 parents=124703f4-8b4f-4fa6-9f4d-2d4468bb54a0
-- singularity:supersedes 6b661ac1
-- singularity:supersedes 6b661ac1 <- 1280eff4
-- singularity:phase expand
CREATE TABLE "auth_scopesGranted_triggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"job_with" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"one_shot" boolean DEFAULT true NOT NULL,
	"declared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider_id" text
);
CREATE INDEX "auth_scopesGranted_triggers_providerId_idx" ON "auth_scopesGranted_triggers" USING btree ("provider_id") WHERE enabled;
-- singularity:phase contract
-- singularity:claims
