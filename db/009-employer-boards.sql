BEGIN;

ALTER TABLE scouting_runs DROP CONSTRAINT scouting_runs_source_check;
ALTER TABLE scouting_runs ADD CONSTRAINT scouting_runs_source_check
  CHECK (source IN ('greenhouse', 'hacker-news', 'lever', 'ashby'));

DROP INDEX scouting_execution_source_idx;
CREATE UNIQUE INDEX scouting_execution_source_idx
  ON scouting_runs (execution_id, source, board_token);

-- Existing Hacker News evidence can include application paths and tracking parameters.
WITH normalized AS (
  SELECT id, ARRAY(
    SELECT DISTINCT regexp_replace(
      url,
      '^https?://(jobs[.]((eu[.])?lever[.]co|ashbyhq[.]com)/[a-z0-9_-]+/[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12})(/(apply|application))?/?([?#].*)?$',
      'https://\1', 'i'
    )
    FROM unnest(employer_listing_urls) AS url
    ORDER BY 1
  ) AS urls
  FROM job_postings
  WHERE source = 'hacker-news' AND cardinality(employer_listing_urls) > 0
)
UPDATE job_postings AS posting
SET employer_listing_urls = normalized.urls
FROM normalized
WHERE posting.id = normalized.id AND posting.employer_listing_urls IS DISTINCT FROM normalized.urls;

COMMIT;
