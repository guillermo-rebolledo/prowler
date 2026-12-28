BEGIN;

ALTER TABLE scouting_runs DROP CONSTRAINT scouting_runs_source_check;
ALTER TABLE scouting_runs ADD CONSTRAINT scouting_runs_source_check
  CHECK (source IN ('greenhouse', 'hacker-news', 'lever', 'ashby'));

DROP INDEX scouting_execution_source_idx;
CREATE UNIQUE INDEX scouting_execution_source_idx
  ON scouting_runs (execution_id, source, board_token);

COMMIT;
