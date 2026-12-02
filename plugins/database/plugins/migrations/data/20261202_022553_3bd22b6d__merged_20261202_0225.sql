-- singularity:snapshot id=3dc15678-0408-45db-9f24-edafaf377919 parents=b54a1ccc-c411-4617-b944-55221924a93b
-- singularity:supersedes d1ffce67
-- singularity:supersedes d1ffce67 <- bec48b92
-- singularity:phase expand
ALTER TABLE "mail_message_sorts" ADD COLUMN "sorted_under" text;
-- singularity:phase contract
-- singularity:claims
