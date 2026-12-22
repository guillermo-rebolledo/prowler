BEGIN;

ALTER TABLE scouting_runs ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'greenhouse'
  CHECK (source IN ('greenhouse', 'hacker-news'));

ALTER TABLE job_postings ADD COLUMN IF NOT EXISTS employer_listing_url text;

CREATE INDEX IF NOT EXISTS hacker_news_listing_url_idx ON job_postings (employer_listing_url)
  WHERE source = 'hacker-news' AND employer_listing_url IS NOT NULL;

ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS merged_into uuid REFERENCES opportunities(id);

COMMIT;
