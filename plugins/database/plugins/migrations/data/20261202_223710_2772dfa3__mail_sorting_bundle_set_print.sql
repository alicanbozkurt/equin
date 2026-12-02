-- Custom SQL migration file, put your code below! --
-- migration: 20261202_223710__mail_sorting_bundle_set_print --
-- Sorts and sender memos are now stamped with the bundle set they were made
-- under (MAIL_BUNDLE_SET), no longer a hash of the prompt and rules. The
-- hashes below were all made under today's bundle set (since a36cd4712b):
-- relabel them, so this change does not itself make them stale and re-sort
-- the whole cache. Any older hash stays as it is and is re-done once.
UPDATE mail_message_sorts
SET sorted_under = 'direct,code,going-out,reading,promotional,purchases,money,account,social,updates,other'
WHERE sorted_under IN ('19ac4d5ebeedf402f6131fe5c9ae');

UPDATE mail_sender_memo
SET taught_under = 'direct,code,going-out,reading,promotional,purchases,money,account,social,updates,other'
WHERE taught_under IN ('0926f4fb41407f00b0c35ca4a4f4', '02320d902d049d0274746c97e5be');
