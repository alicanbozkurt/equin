-- Custom SQL migration file, put your code below! --
-- migration: 20261206_221638__decisions_handed_back_backfill --
-- Before handed_back_at, a decision went back to Needs you implicitly: once
-- the agent consumed an answer or replied to a note. Stamp those hand-backs,
-- so every open decision keeps the tab it had: one the user answered and
-- nothing of theirs still waits on the agent (no unconsumed answer, no note
-- without a reply) was in Needs you / FYI, and stays there. The rest
-- (something pending, or `other`) were Sent and read Answered.
UPDATE decisions d
   SET handed_back_at = now()
 WHERE d.state NOT IN ('closed', 'other')
   AND d.handed_back_at IS NULL
   AND EXISTS (
     SELECT 1 FROM decision_exchanges x
      WHERE x.decision_id = d.id AND x.kind <> 'update')
   AND NOT EXISTS (
     SELECT 1 FROM decision_exchanges x
      WHERE x.decision_id = d.id
        AND ((x.kind = 'question' AND x.agent_text IS NULL)
          OR (x.kind = 'answer' AND x.consumed_at IS NULL)));
