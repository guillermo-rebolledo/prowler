import { Pool } from "pg";
import type { GreenhousePosting } from "./greenhouse";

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
  status: "queued" | "running" | "succeeded" | "failed";
  posting_count: number | null;
  failure: string | null;
  requested_at: Date;
};

export type Opportunity = {
  id: string;
  title: string;
  location: string | null;
  company_name: string;
  saved: boolean;
};

export type OpportunityDetail = Opportunity & {
  description_html: string;
  company_website: string | null;
  source_url: string;
};

export async function listRuns() {
  const result = await database().query<ScoutingRun>(
    `SELECT id, board_token, status, posting_count, failure, requested_at
     FROM scouting_runs ORDER BY requested_at DESC, id DESC LIMIT 10`,
  );

  return result.rows;
}

export async function listOpportunities(saved: boolean) {
  const result = await database().query<Opportunity>(
    `SELECT o.id, p.title, p.location, p.company_name, (r.decision = 'saved') IS TRUE AS saved
     FROM opportunities o
     JOIN LATERAL (
       SELECT title, location, company_name, first_seen_at
       FROM job_postings WHERE opportunity_id = o.id ORDER BY first_seen_at, id LIMIT 1
     ) p ON true
     LEFT JOIN review_decisions r ON r.opportunity_id = o.id AND r.job_seeker_id = $1
     WHERE ((r.decision = 'saved') IS TRUE) = $2
     ORDER BY p.first_seen_at DESC, p.title, o.id`,
    [jobSeekerId, saved],
  );

  return result.rows;
}

export async function getOpportunity(id: string) {
  const result = await database().query<OpportunityDetail>(
    `SELECT o.id, p.title, p.location, p.company_name, p.company_website, p.description_html,
            p.source_url, (r.decision = 'saved') IS TRUE AS saved
     FROM opportunities o
     JOIN job_postings p ON p.opportunity_id = o.id
     LEFT JOIN review_decisions r ON r.opportunity_id = o.id AND r.job_seeker_id = $1
     WHERE o.id = $2 ORDER BY p.first_seen_at, p.id LIMIT 1`,
    [jobSeekerId, id],
  );

  return result.rows[0];
}

export async function saveOpportunity(id: string) {
  await database().query(
    `INSERT INTO review_decisions (job_seeker_id, opportunity_id, decision)
     SELECT $1, id, 'saved' FROM opportunities WHERE id = $2
     ON CONFLICT (job_seeker_id, opportunity_id) DO NOTHING`,
    [jobSeekerId, id],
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

export async function failRun(id: string, failure: string) {
  await database().query(
    `UPDATE scouting_runs SET status = 'failed', failure = $2, finished_at = now()
     WHERE id = $1 AND status IN ('queued', 'running')`,
    [id, failure],
  );
}

export async function completeGreenhouseRun(id: string, boardToken: string, postings: GreenhousePosting[]) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");

    // Serialize writes for this board so each source posting creates one Opportunity.
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`greenhouse:${boardToken}`]);
    const run = await client.query("SELECT id FROM scouting_runs WHERE id = $1 AND status = 'running' FOR UPDATE", [id]);
    if (!run.rowCount) {
      await client.query("COMMIT");
      return;
    }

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

    await client.query(
      "UPDATE scouting_runs SET status = 'succeeded', posting_count = $2, finished_at = now() WHERE id = $1",
      [id, postings.length],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
