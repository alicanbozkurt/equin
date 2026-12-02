-- singularity:snapshot id=b54a1ccc-c411-4617-b944-55221924a93b parents=443a5074-5ceb-47ce-8e9a-9938f6aea62e
-- singularity:supersedes 5283f72a
-- singularity:phase expand
CREATE TABLE "conversations_system-prompt_notice-stale_triggers" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"job_name" text NOT NULL,
	"job_with" jsonb NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"one_shot" boolean DEFAULT true NOT NULL,
	"declared" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"conversation_id" text
);
ALTER TABLE "conversations_ext_system_prompt" ADD COLUMN "held" jsonb DEFAULT '{}'::jsonb NOT NULL;
CREATE INDEX "conversations_system-prompt_notice-stale_triggers_conversationId_idx" ON "conversations_system-prompt_notice-stale_triggers" USING btree ("conversation_id") WHERE enabled;
-- singularity:phase contract
-- singularity:claims
