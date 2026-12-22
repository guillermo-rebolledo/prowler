BEGIN;

ALTER TABLE candidate_profile_facts
  DROP CONSTRAINT IF EXISTS candidate_profile_facts_status_check,
  ADD CONSTRAINT candidate_profile_facts_status_check
    CHECK (status IN ('draft', 'saved', 'approved'));

COMMIT;
