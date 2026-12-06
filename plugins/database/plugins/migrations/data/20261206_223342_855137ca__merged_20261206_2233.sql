-- singularity:snapshot id=cdd4c996-dcc5-4335-8a8c-98c62e714d5c parents=9ea7862d-a09e-405a-93c9-8d5f2b0341b1
-- singularity:supersedes 72b2c471
-- singularity:phase expand
ALTER TABLE "decisions" ADD COLUMN "handed_back_at" timestamp with time zone;
-- singularity:phase contract
-- singularity:claims
-- 20261206_221638__decisions_handed_back_backfill
