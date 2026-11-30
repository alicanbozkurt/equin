-- singularity:snapshot id=14c9c992-cad0-4c85-8502-f2b00bd4bfa0 parents=3aa18c62-20b3-45d9-81db-ef1313e10ed4
-- singularity:supersedes cd1c4c3c
-- singularity:phase expand
-- singularity:phase contract
DROP TABLE "automation_launch_batches" CASCADE;
DROP TABLE "tasks_ext_launch_decision" CASCADE;
ALTER TABLE "tasks_ext_origin" DROP COLUMN "role";
ALTER TABLE "tasks_ext_origin" DROP COLUMN "released_at";
-- singularity:claims
-- 20261130_144424__drop_launched_task_origins
