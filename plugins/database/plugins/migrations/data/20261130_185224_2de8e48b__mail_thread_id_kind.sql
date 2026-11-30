-- Custom SQL migration file, put your code below! --
-- migration: 20261130_185224__mail_thread_id_kind --
-- Mail thread ids become the `thread` id kind: `thread-<provider id>`
-- (mail/provider/core threadIdKind). The Gmail provider now answers prefixed
-- ids, so rows keyed by the bare id would never be found again.
--
-- The Mail cache is a cache (refilled on the next open): emptied, the
-- account row with it, so the change cursor restarts too.
DELETE FROM mail_query_members;
DELETE FROM mail_queries;
DELETE FROM mail_thread_enrichments;
DELETE FROM mail_thread_bodies;
DELETE FROM mail_threads;
DELETE FROM mail_mailboxes;
DELETE FROM mail_accounts;

-- Drafts and the outbox are user data: their thread ids are rewritten. A
-- local-provider id already reads `thread-<uuid>`; a Gmail one is bare hex.
UPDATE mail_drafts SET thread_id = 'thread-' || thread_id
  WHERE thread_id IS NOT NULL AND thread_id NOT LIKE 'thread-%';
UPDATE mail_drafts SET provider_thread_id = 'thread-' || provider_thread_id
  WHERE provider_thread_id IS NOT NULL AND provider_thread_id NOT LIKE 'thread-%';
UPDATE mail_drafts SET sent_thread_id = 'thread-' || sent_thread_id
  WHERE sent_thread_id IS NOT NULL AND sent_thread_id NOT LIKE 'thread-%';
