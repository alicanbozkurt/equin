-- singularity:snapshot id=e1c3b386-5511-4f9f-858a-d970bcc84c0c parents=6f95c8e8-0e58-4452-a287-04135944befd
-- singularity:supersedes 25ac2f5a
-- singularity:supersedes 25ac2f5a <- 5c2f3668
-- singularity:phase expand
CREATE TABLE "mail_pins" (
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"pinned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_pins_account_id_thread_id_pk" PRIMARY KEY("account_id","thread_id")
);
-- singularity:phase contract
-- singularity:claims
