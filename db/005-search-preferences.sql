BEGIN;

CREATE TABLE IF NOT EXISTS search_preferences (
  job_seeker_id text PRIMARY KEY,
  criteria jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;
