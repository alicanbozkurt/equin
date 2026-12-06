-- singularity:snapshot id=3163c6e0-0bee-48b6-8187-f2e136ae8cea parents=6fc77dd8-71c1-4a3e-b03f-ec04c7761a77
-- singularity:supersedes e720b4c1
-- singularity:phase expand
CREATE TABLE "auth_serviceEnabled_triggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"job_with" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"one_shot" boolean DEFAULT true NOT NULL,
	"declared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"provider_id" text,
	"service" text
);
CREATE INDEX "auth_serviceEnabled_triggers_providerId_idx" ON "auth_serviceEnabled_triggers" USING btree ("provider_id") WHERE enabled;
CREATE INDEX "auth_serviceEnabled_triggers_service_idx" ON "auth_serviceEnabled_triggers" USING btree ("service") WHERE enabled;
-- singularity:phase contract
-- singularity:claims
