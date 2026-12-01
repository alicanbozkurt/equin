-- singularity:snapshot id=661794a3-6b06-4109-9aa0-e726a5ad4298 parents=2c3adc18-372b-4df7-bbde-17a402ecc95b
-- singularity:supersedes 2efd97d4
-- singularity:supersedes 2efd97d4 <- 0183a052
-- singularity:phase expand
ALTER TABLE "mail_message_sorts" ADD COLUMN "failure" text;
ALTER TABLE "mail_message_sorts" ADD COLUMN "failed_ask" text;
-- singularity:phase contract
-- singularity:claims
