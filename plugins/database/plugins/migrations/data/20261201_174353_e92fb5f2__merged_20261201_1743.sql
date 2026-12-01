-- singularity:snapshot id=af41c745-c437-491a-8758-72936660a4e1 parents=dc7463c0-383b-4462-9a26-450659050063
-- singularity:supersedes d5887337
-- singularity:supersedes d5887337 <- 67a14d39
-- singularity:phase expand
ALTER TABLE "mail_message_sorts" ADD COLUMN "held_until" timestamp with time zone;
-- singularity:phase contract
-- singularity:claims
