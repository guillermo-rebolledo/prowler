BEGIN;

CREATE TABLE IF NOT EXISTS candidate_profile_facts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  job_seeker_id text NOT NULL,
  source text NOT NULL CHECK (source IN ('resume', 'linkedin', 'github')),
  source_reference text NOT NULL,
  excerpt text NOT NULL,
  fact text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved')),
  imported_at timestamptz NOT NULL DEFAULT now(),
  approved_at timestamptz,
  UNIQUE (job_seeker_id, source, source_reference, excerpt)
);

COMMIT;
