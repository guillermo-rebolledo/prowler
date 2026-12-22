import { Pool, type PoolClient } from "pg";
import type { GreenhouseOutcome, GreenhousePosting } from "./greenhouse";
import { searchPreferences, type SearchPreferences } from "./preferences";
import type { ProfileFactInput, ProfileSource } from "./profile";

const jobSeekerId = "owner";
let pool: Pool | undefined;

function database() {
  if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is missing.");
  return pool ??= new Pool({
    connectionString: process.env.DATABASE_URL,
    max: 4,
    connectionTimeoutMillis: 10_000,
    idleTimeoutMillis: 5_000,
  });
}

export type ScoutingRun = {
  id: string;
  board_token: string;
  status: "queued" | "running" | "succeeded" | "failed" | "superseded";
  posting_count: number | null;
  failure: string | null;
  requested_at: Date;
};

export type ReviewDecision = "saved" | "dismissed" | "later";
export type PostingAvailability = "open" | "closed" | "needs_verification";

export type Opportunity = {
  id: string;
  title: string;
  location: string | null;
  company_name: string;
  description_html: string;
  availability: PostingAvailability;
  decision: ReviewDecision | null;
};

export type OpportunityDetail = Opportunity & {
  company_website: string | null;
  source_url: string;
};

export type ProfileFactStatus = "draft" | "saved" | "approved";

export type ProfileFact = ProfileFactInput & {
  id: string;
  source: ProfileSource;
  status: ProfileFactStatus;
};

export async function listProfileFacts() {
  const result = await database().query<ProfileFact>(
    `SELECT id, source, source_reference, excerpt, fact, status
     FROM candidate_profile_facts
     WHERE job_seeker_id = $1
     ORDER BY source, imported_at, fact`,
    [jobSeekerId],
  );

  return result.rows;
}

/** Imported facts start as drafts, so nothing reaches matching before the job seeker approves it. */
export async function importProfileFacts(facts: ProfileFactInput[]) {
  if (facts.length === 0) return 0;

  const result = await database().query(
    `INSERT INTO candidate_profile_facts (job_seeker_id, source, source_reference, excerpt, fact)
     SELECT $1, input.source, input.source_reference, input.excerpt, input.fact
     FROM jsonb_to_recordset($2::jsonb)
       AS input(source text, source_reference text, excerpt text, fact text)
     ON CONFLICT (job_seeker_id, source, excerpt) DO NOTHING`,
    [jobSeekerId, JSON.stringify(facts)],
  );

  return result.rowCount ?? 0;
}

/** Store reviewed drafts and edits. A changed approved fact needs approval again. */
export async function saveProfileFacts(facts: { id: string; fact?: string }[]) {
  const result = await database().query(
    `UPDATE candidate_profile_facts AS target
     SET fact = COALESCE(input.fact, target.fact), status = 'saved', approved_at = NULL
     FROM jsonb_to_recordset($2::jsonb) AS input(id uuid, fact text)
     WHERE target.job_seeker_id = $1 AND target.id = input.id
       AND (target.status = 'draft' OR target.fact <> input.fact)`,
    [jobSeekerId, JSON.stringify(facts)],
  );
  return result.rowCount ?? 0;
}

export async function approveProfile() {
  const result = await database().query(
    `UPDATE candidate_profile_facts SET status = 'approved', approved_at = now()
     WHERE job_seeker_id = $1 AND status IN ('draft', 'saved')`,
    [jobSeekerId],
  );

  return result.rowCount ?? 0;
}

export async function removeProfileFacts(ids: string[]) {
  await database().query(
    `DELETE FROM candidate_profile_facts WHERE job_seeker_id = $1 AND id = ANY($2::uuid[])`,
    [jobSeekerId, ids],
  );
}

export async function getPreferences() {
  const result = await database().query<{ criteria: unknown }>(
    "SELECT criteria FROM search_preferences WHERE job_seeker_id = $1",
    [jobSeekerId],
  );
  return searchPreferences.parse(result.rows[0]?.criteria ?? {});
}

export async function savePreferences(preferences: SearchPreferences) {
  await database().query(
    `INSERT INTO search_preferences (job_seeker_id, criteria) VALUES ($1, $2)
     ON CONFLICT (job_seeker_id) DO UPDATE SET criteria = excluded.criteria, updated_at = now()`,
    [jobSeekerId, JSON.stringify(preferences)],
  );
}

export async function listRuns() {
  const result = await database().query<ScoutingRun>(
    `SELECT id, board_token, status, posting_count, failure, requested_at
     FROM scouting_runs ORDER BY requested_at DESC, id DESC LIMIT 10`,
  );

  return result.rows;
}

export async function listOpportunities(decision: "saved" | "later" | null) {
  const result = await database().query<Opportunity>(
    `SELECT o.id, p.title, p.location, p.company_name, p.description_html, p.availability, r.decision
     FROM opportunities o
     JOIN LATERAL (
       SELECT title, location, company_name, description_html, availability, first_seen_at
       FROM job_postings WHERE opportunity_id = o.id ORDER BY first_seen_at, id LIMIT 1
     ) p ON true
     LEFT JOIN review_decisions r ON r.opportunity_id = o.id AND r.job_seeker_id = $1
     WHERE r.decision IS NOT DISTINCT FROM $2::text
     ORDER BY p.first_seen_at DESC, p.title, o.id`,
    [jobSeekerId, decision],
  );

  return result.rows;
}

export async function getOpportunity(id: string) {
  const result = await database().query<OpportunityDetail>(
    `SELECT o.id, p.title, p.location, p.company_name, p.company_website, p.description_html,
            p.source_url, p.availability, r.decision
     FROM opportunities o
     JOIN job_postings p ON p.opportunity_id = o.id
     LEFT JOIN review_decisions r ON r.opportunity_id = o.id AND r.job_seeker_id = $1
     WHERE o.id = $2 ORDER BY p.first_seen_at, p.id LIMIT 1`,
    [jobSeekerId, id],
  );

  return result.rows[0];
}

export async function reviewOpportunity(id: string, decision: ReviewDecision) {
  await database().query(
    `INSERT INTO review_decisions (job_seeker_id, opportunity_id, decision)
     SELECT $1, id, $3 FROM opportunities WHERE id = $2
     ON CONFLICT (job_seeker_id, opportunity_id) DO UPDATE SET
       decision = excluded.decision, decided_at = now()
     WHERE review_decisions.decision <> excluded.decision`,
    [jobSeekerId, id, decision],
  );
}

export async function recordStart(id: string, boardToken: string, workflowRunId: string | null) {
  await database().query(
    `INSERT INTO scouting_runs (id, board_token, workflow_run_id, status, failure, finished_at)
     VALUES ($1, $2, $3, CASE WHEN $3::text IS NULL THEN 'failed' ELSE 'queued' END,
             CASE WHEN $3 IS NULL THEN 'The workflow could not start.' END,
             CASE WHEN $3 IS NULL THEN now() END)
     ON CONFLICT (id) DO NOTHING`,
    [id, boardToken, workflowRunId],
  );
}

export async function beginRun(id: string, boardToken: string, workflowRunId: string) {
  const result = await database().query(
    `INSERT INTO scouting_runs (id, board_token, workflow_run_id, status)
     VALUES ($1, $2, $3, 'running')
     ON CONFLICT (id) DO UPDATE
       SET status = 'running', workflow_run_id = excluded.workflow_run_id, failure = NULL, finished_at = NULL
     WHERE scouting_runs.status IN ('queued', 'running') OR scouting_runs.workflow_run_id IS NULL`,
    [id, boardToken, workflowRunId],
  );

  return result.rowCount === 1;
}

export async function finishGreenhouseRun(id: string, boardToken: string, outcome: GreenhouseOutcome) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");

    // Serialize board updates so overlapping runs cannot reverse newer availability evidence.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`greenhouse:${boardToken}`]);
    const run = await client.query<{ status: string; superseded: boolean }>(
      `SELECT run.status, EXISTS (
         SELECT 1 FROM scouting_runs newer
         WHERE newer.board_token = run.board_token
           AND newer.source_checked_at >= $3::timestamptz
       ) AS superseded
       FROM scouting_runs run
       WHERE run.id = $1 AND run.board_token = $2 AND run.status IN ('queued', 'running')
       FOR UPDATE OF run`,
      [id, boardToken, outcome.checkedAt],
    );

    const current = run.rows[0];
    if (current) {
      const postings = "postings" in outcome ? outcome.postings : null;
      const failure = "failure" in outcome ? outcome.failure : null;
      const applied = current.status === "running" && !current.superseded;
      if (applied) {
        if (postings) {
          await upsertGreenhousePostings(client, boardToken, postings);
          await client.query(
            `UPDATE job_postings
             SET availability = CASE WHEN source_posting_id = ANY($2::text[]) THEN 'open' ELSE 'closed' END
             WHERE source = 'greenhouse' AND source_board = $1
               AND availability <> CASE WHEN source_posting_id = ANY($2::text[]) THEN 'open' ELSE 'closed' END`,
            [boardToken, postings.map(({ source_posting_id }) => source_posting_id)],
          );
        } else {
          await client.query(
            `UPDATE job_postings SET availability = 'needs_verification'
             WHERE source = 'greenhouse' AND source_board = $1 AND availability = 'open'`,
            [boardToken],
          );
        }
      }

      const status = current.superseded && current.status === "running" ? "superseded" : postings ? "succeeded" : "failed";
      await client.query(
        `UPDATE scouting_runs SET status = $2, posting_count = $3, failure = $4,
            source_checked_at = $5, finished_at = now() WHERE id = $1`,
        [id, status, postings?.length ?? null, failure, applied ? outcome.checkedAt : null],
      );
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function upsertGreenhousePostings(client: PoolClient, boardToken: string, postings: GreenhousePosting[]) {
  await client.query(
    `WITH input AS (
       SELECT * FROM jsonb_to_recordset($2::jsonb) AS posting(
         source_posting_id text, source_url text, source_updated_at timestamptz, title text, location text,
         description_html text, company_name text, company_website text
       )
     ), missing AS MATERIALIZED (
       SELECT input.source_posting_id, gen_random_uuid() AS opportunity_id
       FROM input LEFT JOIN job_postings p
         ON p.source = 'greenhouse' AND p.source_board = $1 AND p.source_posting_id = input.source_posting_id
       WHERE p.id IS NULL
     ), created AS (
       INSERT INTO opportunities (id) SELECT opportunity_id FROM missing RETURNING id
     )
     INSERT INTO job_postings (
       opportunity_id, source, source_board, source_posting_id, source_url, source_updated_at, title,
       location, description_html, company_name, company_website
     )
     SELECT coalesce(created.id, p.opportunity_id), 'greenhouse', $1, input.source_posting_id,
            input.source_url, input.source_updated_at, input.title, input.location,
            input.description_html, input.company_name, input.company_website
     FROM input LEFT JOIN job_postings p
       ON p.source = 'greenhouse' AND p.source_board = $1 AND p.source_posting_id = input.source_posting_id
     LEFT JOIN missing m ON m.source_posting_id = input.source_posting_id
     LEFT JOIN created ON created.id = m.opportunity_id
     ON CONFLICT (source, source_board, source_posting_id) DO UPDATE SET
       source_url = excluded.source_url,
       source_updated_at = excluded.source_updated_at,
       last_seen_at = now(),
       title = excluded.title,
       location = excluded.location,
       description_html = excluded.description_html,
       company_name = excluded.company_name,
       company_website = excluded.company_website
     WHERE job_postings.source_updated_at IS NULL
        OR excluded.source_updated_at IS NULL
        OR excluded.source_updated_at >= job_postings.source_updated_at`,
    [boardToken, JSON.stringify(postings)],
  );
}
