-- singularity:snapshot id=debf0f5b-98e8-46eb-9468-4896e2e87324 parents=957fe92e-acc9-44ca-8947-ef8d7a325b78
-- singularity:supersedes 58299a97
-- singularity:phase expand
ALTER TABLE "mail_pins" ADD COLUMN "locked" boolean DEFAULT true NOT NULL;
ALTER TABLE "mail_pins" ADD COLUMN "pinned" boolean DEFAULT false NOT NULL;
-- singularity:phase contract
-- singularity:claims
