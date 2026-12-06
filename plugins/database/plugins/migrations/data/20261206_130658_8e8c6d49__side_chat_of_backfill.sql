-- Custom SQL migration file, put your code below! --
-- migration: 20261206_130658__side_chat_of_backfill --
-- "Side chat of" for the side chats started before the field existed
-- (research/2026-12-06-global-side-chat-lifecycle.md §4): the tasks the three
-- useStartThread hosts filed (a scratch run filed from that plugin). Other
-- scratch runs (triage, Sonata's transcription) are launched by a server, not
-- hosted as a thread, and stay ordinary. Idempotent: a task that already has
-- the field keeps it.
INSERT INTO "tasks_ext_thread_host" ("parent_id", "side_chat_of")
SELECT DISTINCT t."id", t."filed_from"
  FROM "tasks" t JOIN "attempts" a ON a."task_id" = t."id"
 WHERE a."workspace"->>'kind' = 'scratch' AND t."filed_from" IN ('tasks.decisions.ask', 'hints.ask', 'apps.places.places-map')
ON CONFLICT ("parent_id") DO NOTHING;
