-- singularity:snapshot id=b8c90985-bea2-461e-aeb2-07555193a9dc parents=a8db57f3-b9ed-4feb-87b5-5284c6bf665d
-- singularity:supersedes d999abf2
-- singularity:phase expand
ALTER TABLE "table_mirror_replicas" ADD COLUMN "unserved_tables" jsonb;
-- singularity:phase contract
-- singularity:claims
