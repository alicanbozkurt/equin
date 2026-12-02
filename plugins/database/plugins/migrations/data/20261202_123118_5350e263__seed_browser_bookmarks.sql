-- Custom SQL migration file, put your code below! --
-- migration: 20261202_123118__seed_browser_bookmarks --

-- The Browser start page's default pins, seeded as ordinary bookmarks so the
-- user can delete them (they replace the start page's hardcoded quick links:
-- Example / Hacker News / MDN). Fixed stamped ids (`bkmk-<epochSeconds>-<6>`),
-- one second apart so the start page's createdAt-asc order is Google,
-- equin.ai, Wikipedia.
--
-- IDEMPOTENT and FORK-SAFE: a row is inserted only when its id is new and its
-- url is not bookmarked already, so a re-run or a fork of a database that
-- applied it is a no-op.
INSERT INTO browser_bookmarks (id, url, title, created_at)
SELECT v.id, v.url, v.title, now() + v.offset_s * interval '1 second'
FROM (VALUES
  ('bkmk-1796181400-google', 'https://www.google.com/', 'Google', 0),
  ('bkmk-1796181401-equinai', 'https://equin.ai/', 'equin.ai', 1),
  ('bkmk-1796181402-wikipd', 'https://www.wikipedia.org/', 'Wikipedia', 2)
) AS v(id, url, title, offset_s)
WHERE NOT EXISTS (
  SELECT 1 FROM browser_bookmarks b
  WHERE b.id = v.id OR rtrim(b.url, '/') = rtrim(v.url, '/')
);
