-- Custom SQL migration file, put your code below! --
-- migration: 20261204_190727__mail_cache_relist_locally_maintained --
-- One-time repair (D50 → A, dec-1796265661-3m8ukl; task-1796263555-942p42).
-- Until the fill moved a query's floor by where a message is LISTED
-- (Gmail's receipt order) instead of its date, a late-delivered message
-- made a fill skip the threads listed after it: they sit inside the covered
-- range but are no member, and coverage says the range is whole, so the
-- cache never lists them again. A locally maintained query (Inbox, labels,
-- bundles' base) is never re-listed on its own. Unverified, its next read
-- answers the members it holds and re-lists it once in the background
-- (head to floor, background priority) — finding the skipped threads.
UPDATE mail_queries SET verified_cursor = NULL
WHERE locally_maintained AND verified_cursor IS NOT NULL;
