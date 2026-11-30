-- singularity:snapshot id=3aa18c62-20b3-45d9-81db-ef1313e10ed4 parents=84fdbcb0-08b8-4e4d-99a1-8de2650514a6
-- singularity:supersedes e0814638
-- singularity:phase expand
CREATE TABLE "deploy_public_path_outages" (
	"id" text PRIMARY KEY NOT NULL,
	"deployment_id" text NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"last_miss_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"misses" integer NOT NULL,
	"probes" integer NOT NULL,
	"kinds" jsonb NOT NULL,
	"link_states" jsonb NOT NULL
);
CREATE INDEX "deploy_public_path_outages_deployment_idx" ON "deploy_public_path_outages" USING btree ("deployment_id","since" DESC NULLS LAST);
CREATE INDEX "deploy_public_path_outages_since_idx" ON "deploy_public_path_outages" USING btree ("since");
-- singularity:phase contract
ALTER TABLE "deploy_public_path_outages" ADD CONSTRAINT "deploy_public_path_outages_deployment_id_deploy_deployments_id_fk" FOREIGN KEY ("deployment_id") REFERENCES "public"."deploy_deployments"("id") ON DELETE cascade ON UPDATE no action;
-- singularity:claims
