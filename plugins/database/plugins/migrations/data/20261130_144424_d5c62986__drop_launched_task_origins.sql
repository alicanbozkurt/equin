-- Custom SQL migration file, put your code below! --
-- migration: 20261130_144424__drop_launched_task_origins --
-- The launch kind (Sidequest autopilot) is gone. Its `launched` origin rows
-- marked tasks a person filed, which the automation only started; once the
-- `role` column is dropped they would read as filings of an automation that no
-- longer exists. Delete them before the schema migration drops the column.
DELETE FROM "tasks_ext_origin" WHERE "role" = 'launched';
