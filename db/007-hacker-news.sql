BEGIN;

ALTER TABLE scouting_runs ADD COLUMN IF NOT EXISTS source text NOT NULL DEFAULT 'greenhouse'
  CHECK (source IN ('greenhouse', 'hacker-news'));

ALTER TABLE job_postings ADD COLUMN IF NOT EXISTS employer_listing_urls text[] NOT NULL DEFAULT '{}';

CREATE INDEX IF NOT EXISTS hacker_news_listing_url_idx ON job_postings USING gin (employer_listing_urls)
  WHERE source = 'hacker-news';

CREATE INDEX IF NOT EXISTS hacker_news_comment_url_idx ON job_postings (source_url)
  WHERE source = 'hacker-news';

ALTER TABLE opportunities ADD COLUMN IF NOT EXISTS merged_into uuid REFERENCES opportunities(id);

COMMIT;
