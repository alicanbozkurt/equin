-- singularity:snapshot id=9ea7862d-a09e-405a-93c9-8d5f2b0341b1 parents=3163c6e0-0bee-48b6-8187-f2e136ae8cea
-- singularity:supersedes ef355282
-- singularity:phase expand
CREATE TABLE "analytics_visits_changed_days" (
	"day" date PRIMARY KEY NOT NULL,
	"changed_xid" bigint NOT NULL
);
-- singularity:phase contract
-- singularity:claims
-- 20261206_213240__analytics_rollup_pending_backfill
