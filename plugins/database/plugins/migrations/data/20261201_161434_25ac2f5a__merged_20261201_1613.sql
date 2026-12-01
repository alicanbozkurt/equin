-- singularity:snapshot id=eb200e28-f174-408e-aa14-8b7c5c633621 parents=6f95c8e8-0e58-4452-a287-04135944befd
-- singularity:supersedes 5c2f3668
-- singularity:phase expand
CREATE TABLE "mail_pins" (
	"account_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"pinned_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_pins_account_id_thread_id_pk" PRIMARY KEY("account_id","thread_id")
);
-- singularity:phase contract
-- singularity:claims
