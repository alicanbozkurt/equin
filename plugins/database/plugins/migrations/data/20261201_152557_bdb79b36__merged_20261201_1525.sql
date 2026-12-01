-- singularity:snapshot id=ebb280f6-8cb7-457e-b455-856c964d8b1c parents=95abf019-e139-4160-affe-87ab96fb4e51
-- singularity:supersedes 0260e4b6
-- singularity:phase expand
CREATE TABLE "mail_message_sorts" (
	"account_id" text NOT NULL,
	"message_id" text NOT NULL,
	"thread_id" text NOT NULL,
	"state" text NOT NULL,
	"bundle" text,
	"needs" boolean,
	"by" text,
	"rule" text,
	"sender_key" text,
	"sorted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_message_sorts_account_id_message_id_pk" PRIMARY KEY("account_id","message_id")
);
CREATE TABLE "mail_sender_memo" (
	"account_id" text NOT NULL,
	"sender_key" text NOT NULL,
	"bundle" text,
	"agree_count" integer DEFAULT 0 NOT NULL,
	"ever_needs" boolean DEFAULT false NOT NULL,
	"ever_fact" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_sender_memo_account_id_sender_key_pk" PRIMARY KEY("account_id","sender_key")
);
CREATE TABLE "mail_sender_rules" (
	"account_id" text NOT NULL,
	"sender_key" text NOT NULL,
	"bundle" text NOT NULL,
	"needs" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "mail_sender_rules_account_id_sender_key_pk" PRIMARY KEY("account_id","sender_key")
);
CREATE INDEX "mail_message_sorts_thread_idx" ON "mail_message_sorts" USING btree ("account_id","thread_id");
-- singularity:phase contract
-- singularity:claims
