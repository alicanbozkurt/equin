-- singularity:snapshot id=47404380-ca17-4b81-a234-599377b87df1 parents=43715129-c2b9-4cbf-b884-65eff97389fc
-- singularity:supersedes 3e3c9b56
-- singularity:supersedes 3e3c9b56 <- 4a84cc38
-- singularity:phase expand
ALTER TABLE "supervisor_session_handoffs" RENAME TO "task_handoffs";
ALTER TABLE "task_handoffs" DROP CONSTRAINT "supervisor_session_handoffs_from_task_id_tasks_id_fk";
ALTER TABLE "task_handoffs" DROP CONSTRAINT "supervisor_session_handoffs_role_id_supervisor_roles_id_fk";
ALTER TABLE "task_handoffs" DROP CONSTRAINT "supervisor_session_handoffs_to_task_id_tasks_id_fk";
DROP INDEX "supervisor_session_handoffs_pending_idx";
ALTER TABLE "task_handoffs" ADD COLUMN "from_conversation_id" text;
CREATE INDEX "task_handoffs_to_task_idx" ON "task_handoffs" USING btree ("to_task_id") WHERE "task_handoffs"."to_task_id" IS NOT NULL;
-- singularity:phase contract
ALTER TABLE "task_handoffs" ADD CONSTRAINT "task_handoffs_from_task_id_tasks_id_fk" FOREIGN KEY ("from_task_id") REFERENCES "public"."tasks"("id") ON DELETE cascade ON UPDATE no action;
ALTER TABLE "task_handoffs" ADD CONSTRAINT "task_handoffs_to_task_id_tasks_id_fk" FOREIGN KEY ("to_task_id") REFERENCES "public"."tasks"("id") ON DELETE set null ON UPDATE no action;
ALTER TABLE "task_handoffs" DROP COLUMN "role_id";
-- singularity:claims
