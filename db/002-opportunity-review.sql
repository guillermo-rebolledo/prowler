BEGIN;

ALTER TABLE review_decisions DROP CONSTRAINT IF EXISTS review_decisions_decision_check;
ALTER TABLE review_decisions ADD CONSTRAINT review_decisions_decision_check
  CHECK (decision IN ('saved', 'dismissed', 'later'));

ALTER TABLE job_postings ADD COLUMN IF NOT EXISTS availability text NOT NULL DEFAULT 'needs_verification'
  CHECK (availability IN ('open', 'closed', 'needs_verification'));

ALTER TABLE scouting_runs ADD COLUMN IF NOT EXISTS source_checked_at timestamptz;
ALTER TABLE scouting_runs DROP CONSTRAINT IF EXISTS scouting_runs_status_check;
ALTER TABLE scouting_runs ADD CONSTRAINT scouting_runs_status_check
  CHECK (status IN ('queued', 'running', 'succeeded', 'failed', 'superseded'));

COMMIT;
