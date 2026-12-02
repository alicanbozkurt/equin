-- singularity:snapshot id=55682151-0008-445e-ad1b-69c383a612a3 parents=87f6ace1-33a8-4d35-8434-76438b435bd0
-- singularity:supersedes 9073bbdf 4e49bcf9
-- singularity:phase expand
ALTER TABLE "mail_sort_check_draws" ADD COLUMN "resort" jsonb;
ALTER TABLE "mail_sender_memo" ADD COLUMN "taught_under" text;
-- singularity:phase contract
-- singularity:claims
