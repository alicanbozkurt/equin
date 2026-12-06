-- singularity:snapshot id=9c7772b2-68bc-4617-8a16-aab87d11613c parents=b8c90985-bea2-461e-aeb2-07555193a9dc
-- singularity:supersedes 53f79561
-- singularity:phase expand
ALTER TABLE "table_mirror_replicas" ADD COLUMN "pass_restarts" integer DEFAULT 0 NOT NULL;
-- singularity:phase contract
-- singularity:claims
