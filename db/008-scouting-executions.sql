BEGIN;

CREATE TABLE IF NOT EXISTS scouting_executions (
  id uuid PRIMARY KEY,
  workflow_run_id text NOT NULL UNIQUE,
  schedule_execution_id text UNIQUE,
  requested_at timestamptz NOT NULL DEFAULT clock_timestamp(),
  finished_at timestamptz
);

CREATE UNIQUE INDEX IF NOT EXISTS scouting_single_active_execution_idx
  ON scouting_executions ((true)) WHERE finished_at IS NULL;

CREATE INDEX IF NOT EXISTS scouting_manual_requested_at_idx
  ON scouting_executions (requested_at DESC) WHERE schedule_execution_id IS NULL;

ALTER TABLE scouting_runs ADD COLUMN IF NOT EXISTS execution_id uuid REFERENCES scouting_executions(id);

CREATE UNIQUE INDEX IF NOT EXISTS scouting_execution_source_idx
  ON scouting_runs (execution_id, source);

CREATE INDEX IF NOT EXISTS scouting_source_last_success_idx
  ON scouting_runs (source, board_token, source_checked_at DESC) WHERE status = 'succeeded';

COMMIT;
