BEGIN;

ALTER TABLE scouting_runs ADD COLUMN IF NOT EXISTS assessment_pending boolean NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS fit_assessments (
  opportunity_id uuid NOT NULL REFERENCES opportunities(id),
  input_key text NOT NULL,
  assessment jsonb NOT NULL,
  PRIMARY KEY (opportunity_id, input_key)
);

CREATE TABLE IF NOT EXISTS matching_calls (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  opportunity_id uuid NOT NULL REFERENCES opportunities(id),
  input_key text NOT NULL,
  reserved_at timestamptz NOT NULL DEFAULT now(),
  finished_at timestamptz,
  retry_after timestamptz,
  tokens integer NOT NULL,
  estimated_microusd integer NOT NULL
);

CREATE INDEX IF NOT EXISTS matching_calls_reserved_at_idx ON matching_calls (reserved_at);

COMMIT;
