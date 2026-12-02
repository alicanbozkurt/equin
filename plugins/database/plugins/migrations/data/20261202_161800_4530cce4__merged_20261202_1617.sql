-- singularity:snapshot id=46b5e0c0-1b7e-4315-968b-bbe4fb151e6b parents=2fe49360-3cb3-4453-ba8f-c5ea46afebea
-- singularity:supersedes 31e79b63 dd3d253d
-- singularity:phase expand
CREATE TABLE "site_mail_check_asks" (
	"domain" text PRIMARY KEY NOT NULL,
	"asked_at" timestamp with time zone NOT NULL,
	"deployment_id" text NOT NULL,
	"box_at" timestamp with time zone NOT NULL
);
-- singularity:phase contract
-- singularity:claims
