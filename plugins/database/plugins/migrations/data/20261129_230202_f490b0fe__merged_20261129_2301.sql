-- singularity:snapshot id=3bbbbd77-a65d-4af3-bd27-9611843db0f3 parents=84f597cf-f0ad-4976-bd90-ac31496cc636
-- singularity:supersedes 358a7e63
-- singularity:phase expand
ALTER TABLE "supervisor_event_pending" ADD COLUMN "waited" boolean DEFAULT false NOT NULL;
-- singularity:phase contract
-- singularity:claims
