-- singularity:snapshot id=957fe92e-acc9-44ca-8947-ef8d7a325b78 parents=46b5e0c0-1b7e-4315-968b-bbe4fb151e6b
-- singularity:supersedes 48e97275
-- singularity:phase expand
-- singularity:phase contract
ALTER TABLE "mail_message_sorts" DROP COLUMN "sorted_under";
ALTER TABLE "mail_sender_memo" DROP COLUMN "taught_under";
-- singularity:claims
