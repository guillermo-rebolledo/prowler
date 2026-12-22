BEGIN;

CREATE TABLE IF NOT EXISTS scouting_runs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  board_token text NOT NULL,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'running', 'succeeded', 'failed')),
  workflow_run_id text UNIQUE,
  posting_count integer,
  failure text,
  requested_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz
);

CREATE TABLE IF NOT EXISTS opportunities (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid()
);

CREATE TABLE IF NOT EXISTS job_postings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  opportunity_id uuid NOT NULL REFERENCES opportunities(id),
  source text NOT NULL,
  source_board text NOT NULL,
  source_posting_id text NOT NULL,
  source_url text NOT NULL,
  source_updated_at timestamptz,
  first_seen_at timestamptz NOT NULL DEFAULT now(),
  last_seen_at timestamptz NOT NULL DEFAULT now(),
  title text NOT NULL,
  location text,
  description_html text NOT NULL,
  company_name text NOT NULL,
  company_website text,
  UNIQUE (source, source_board, source_posting_id)
);

CREATE INDEX IF NOT EXISTS job_postings_opportunity_id_idx ON job_postings (opportunity_id);

CREATE TABLE IF NOT EXISTS review_decisions (
  job_seeker_id text NOT NULL,
  opportunity_id uuid NOT NULL REFERENCES opportunities(id),
  decision text NOT NULL CHECK (decision IN ('saved')),
  decided_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (job_seeker_id, opportunity_id)
);

COMMIT;
