import { Pool, type PoolClient } from "pg";
import { getRun } from "workflow/api";
import { WorkflowRunNotFoundError } from "workflow/errors";
import type { sourceLabels } from "./employer-boards";
import type { FitAssessment, MatchingContext } from "./fit";
import { employerListingUrl, greenhouseListingUrl, type SourceOutcome, type SourcePosting } from "./posting";
import { searchPreferences, type SearchPreferences } from "./preferences";
import type { ProfileFactInput, ProfileSource } from "./profile";

const jobSeekerId = "owner";
const lockScouting = "SELECT pg_advisory_xact_lock(hashtext('prowler:scouting'))";
const lockPostings = "SELECT pg_advisory_xact_lock(hashtext('scouting_postings'))";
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

export type ScoutingSource = keyof typeof sourceLabels;

export type ScoutingSourceResult = {
  source: ScoutingSource;
  id: string;
  board_token: string;
  status: "queued" | "running" | "succeeded" | "failed" | "superseded";
  posting_count: number | null;
  failure: string | null;
  requested_at: Date;
  assessment_pending: boolean;
  trigger: "manual" | "scheduled" | null;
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
  const result = await database().query<{ status: ProfileFactStatus }>(
    `DELETE FROM candidate_profile_facts WHERE job_seeker_id = $1 AND id = ANY($2::uuid[]) RETURNING status`,
    [jobSeekerId, ids],
  );
  return result.rows.some(({ status }) => status === "approved");
}

export async function getPreferences() {
  const result = await database().query<{ criteria: unknown }>(
    "SELECT criteria FROM search_preferences WHERE job_seeker_id = $1",
    [jobSeekerId],
  );
  return searchPreferences.parse(result.rows[0]?.criteria ?? {});
}

export async function savePreferences(preferences: SearchPreferences) {
  const result = await database().query(
    `INSERT INTO search_preferences (job_seeker_id, criteria) VALUES ($1, $2)
     ON CONFLICT (job_seeker_id) DO UPDATE SET criteria = excluded.criteria, updated_at = now()
     WHERE search_preferences.criteria IS DISTINCT FROM excluded.criteria`,
    [jobSeekerId, JSON.stringify(preferences)],
  );
  return result.rowCount === 1;
}

export async function listSourceResults() {
  const result = await database().query<ScoutingSourceResult>(
    `SELECT recent.id, source, board_token, status, posting_count, failure,
       recent.requested_at, assessment_pending, CASE WHEN execution.id IS NULL THEN NULL
         WHEN execution.schedule_execution_id IS NULL THEN 'manual' ELSE 'scheduled' END AS trigger
     FROM (
       SELECT *, row_number() OVER (PARTITION BY source, board_token ORDER BY requested_at DESC, id DESC) AS rank
       FROM scouting_runs
     ) recent LEFT JOIN scouting_executions execution ON execution.id = recent.execution_id
     WHERE rank <= 10 ORDER BY recent.requested_at DESC, recent.id DESC`,
  );

  return result.rows;
}

// Prefer the employer listing when multiple sources describe the same Opportunity.
const primaryPosting = `JOIN LATERAL (
  SELECT * FROM job_postings WHERE opportunity_id = o.id
  ORDER BY (source <> 'hacker-news') DESC, first_seen_at, id LIMIT 1
) p ON true`;

const opportunityColumns = `o.id, p.title, p.location, p.company_name, p.company_website,
  p.description_html, p.source_url, p.availability, r.decision`;

export async function listOpportunities(decision: "saved" | "later" | null) {
  const result = await database().query<Opportunity>(
    `SELECT ${opportunityColumns} FROM opportunities o
     ${primaryPosting}
     LEFT JOIN review_decisions r ON r.opportunity_id = o.id AND r.job_seeker_id = $1
     WHERE r.decision IS NOT DISTINCT FROM $2::text
     ORDER BY p.first_seen_at DESC, p.title, o.id`,
    [jobSeekerId, decision],
  );

  return result.rows;
}

export async function getOpportunity(id: string) {
  const result = await database().query<Opportunity & { hacker_news_urls: string[]; source: ScoutingSource }>(
    `SELECT ${opportunityColumns}, p.source, ARRAY(
       SELECT DISTINCT source_url FROM job_postings
       WHERE opportunity_id = o.id AND source = 'hacker-news' ORDER BY source_url
     ) AS hacker_news_urls FROM opportunities o
     ${primaryPosting}
     LEFT JOIN review_decisions r ON r.opportunity_id = o.id AND r.job_seeker_id = $1
     WHERE o.id = (SELECT coalesce(merged_into, id) FROM opportunities WHERE id = $2)`,
    [jobSeekerId, id],
  );

  return result.rows[0];
}

export async function listMatchableOpportunityIds() {
  const result = await database().query<{ id: string }>(
    `SELECT o.id FROM opportunities o
     ${primaryPosting} WHERE p.availability <> 'closed'
     ORDER BY p.first_seen_at DESC, p.title, o.id`,
  );
  return result.rows.map(({ id }) => id);
}

export async function getMatchingContext(): Promise<MatchingContext> {
  const { rows: [row] } = await database().query<{ preferences: unknown; approved_facts: string[] }>(
    `SELECT (SELECT criteria FROM search_preferences WHERE job_seeker_id = $1) AS preferences,
        ARRAY(SELECT fact FROM candidate_profile_facts
              WHERE job_seeker_id = $1 AND status = 'approved') AS approved_facts`,
    [jobSeekerId],
  );
  return { preferences: searchPreferences.parse(row.preferences ?? {}), approvedFacts: row.approved_facts };
}

export async function getFitAssessments(keys: { id: string; key: string }[]) {
  if (keys.length === 0) return new Map<string, FitAssessment>();

  const result = await database().query<{ id: string; assessment: FitAssessment }>(
    `SELECT fit.opportunity_id AS id, fit.assessment FROM fit_assessments fit
     JOIN jsonb_to_recordset($1::jsonb) AS input(id uuid, key text)
       ON (fit.opportunity_id, fit.input_key) = (input.id, input.key)`,
    [JSON.stringify(keys)],
  );
  return new Map(result.rows.map(({ id, assessment }) => [id, assessment]));
}

export async function reserveMatchingCall(id: string, key: string, tokens: number, cost: number) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('prowler:matching'))");
    const { rows: [state] } = await client.query<{ exists: boolean; paused: boolean }>(
      `SELECT EXISTS (SELECT 1 FROM fit_assessments WHERE opportunity_id = $1 AND input_key = $2)
          OR EXISTS (
            SELECT 1 FROM matching_calls WHERE opportunity_id = $1 AND input_key = $2
              AND finished_at IS NULL AND reserved_at >= now() - interval '2 minutes'
          ) AS exists,
          (count(*) FILTER (WHERE reserved_at >= date_trunc('day', now(), 'UTC'))) >= 100
          OR coalesce(sum(tokens) FILTER (WHERE reserved_at >= date_trunc('day', now(), 'UTC')), 0) + $3 > 200000
          OR coalesce(sum(estimated_microusd) FILTER (WHERE reserved_at >= date_trunc('month', now(), 'UTC')), 0) + $4 > 5000000
          OR coalesce(bool_or(retry_after > now()), false) AS paused
       FROM matching_calls WHERE reserved_at >= date_trunc('month', now(), 'UTC') OR retry_after > now()`,
      [id, key, tokens, cost],
    );
    let reservation = null;
    if (!state.exists && !state.paused) {
      const result = await client.query<{ id: string }>(
        `INSERT INTO matching_calls (opportunity_id, input_key, tokens, estimated_microusd)
         VALUES ($1, $2, $3, $4) RETURNING id`,
        [id, key, tokens, cost],
      );
      reservation = result.rows[0].id;
    }
    await client.query("COMMIT");
    if (state.exists) return { status: "skip" } as const;
    return reservation ? { status: "reserved", id: reservation } as const : { status: "paused" } as const;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function finishMatchingCall(id: string, result: {
  tokens?: number;
  cost?: number;
  retryAfter?: Date;
  assessment?: FitAssessment;
}) {
  await database().query(
    `WITH finished AS (
       UPDATE matching_calls SET finished_at = now(), tokens = coalesce($2, tokens),
           estimated_microusd = coalesce($3, estimated_microusd), retry_after = $4
       WHERE id = $1 AND finished_at IS NULL RETURNING opportunity_id, input_key
     )
     INSERT INTO fit_assessments (opportunity_id, input_key, assessment)
     SELECT opportunity_id, input_key, $5::jsonb FROM finished WHERE $5::jsonb IS NOT NULL
     ON CONFLICT DO NOTHING`,
    [id, result.tokens ?? null, result.cost ?? null, result.retryAfter ?? null, result.assessment ?? null],
  );
}

export async function reviewOpportunity(id: string, decision: ReviewDecision) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query(lockPostings);
    await client.query(
      `INSERT INTO review_decisions (job_seeker_id, opportunity_id, decision)
       SELECT $1, coalesce(merged_into, id), $3 FROM opportunities WHERE id = $2
       ON CONFLICT (job_seeker_id, opportunity_id) DO UPDATE SET
         decision = excluded.decision, decided_at = now()
       WHERE review_decisions.decision <> excluded.decision`,
      [jobSeekerId, id, decision],
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function markAssessmentFinished(id: string) {
  await database().query("UPDATE scouting_runs SET assessment_pending = false WHERE id = $1", [id]);
}

type SourceRun = { id: string; source: ScoutingSource; boardToken: string };

const unfinishedSource = "(status IN ('queued', 'running') OR assessment_pending)";
const settleSource = `UPDATE scouting_runs SET
  status = CASE WHEN status IN ('queued', 'running') THEN 'failed' ELSE status END,
  failure = CASE WHEN status IN ('queued', 'running') THEN 'Scouting ended before this source finished.' ELSE failure END,
  finished_at = coalesce(finished_at, now()), assessment_pending = false`;

async function hasActiveScouting(client: Pool | PoolClient) {
  const { rows } = await client.query<{ id: string; workflow_run_id: string | null; recent: boolean; legacy: boolean }>(
    `SELECT id, workflow_run_id, requested_at > now() - interval '10 minutes' AS recent, false AS legacy
     FROM scouting_executions WHERE finished_at IS NULL
     UNION ALL
     SELECT id, workflow_run_id, requested_at > now() - interval '10 minutes', true
     FROM scouting_runs WHERE execution_id IS NULL AND ${unfinishedSource}`,
  );

  let active = false;
  // Older deployments started one workflow per source and could still be running after an upgrade.
  for (const row of rows) {
    if (row.workflow_run_id) {
      try {
        const status = await getRun(row.workflow_run_id).status;
        if (status === "pending" || status === "running") {
          active = true;
          continue;
        }
      } catch (error) {
        if (!WorkflowRunNotFoundError.is(error)) throw error;
        // A newly accepted workflow can queue before its run is visible.
        if (row.recent) {
          active = true;
          continue;
        }
      }
    }

    if (row.legacy) {
      await client.query(`${settleSource} WHERE id = $1 AND ${unfinishedSource}`, [row.id]);
    } else {
      await finishExecution(row.id, client);
    }
  }
  return active;
}

async function getCooldownUntil(client: Pool | PoolClient) {
  const { rows: [state] } = await client.query<{ until: Date | null }>(
    `SELECT max(requested_at) + interval '30 minutes' AS until FROM (
       SELECT requested_at FROM scouting_executions WHERE schedule_execution_id IS NULL
       UNION ALL
       SELECT requested_at FROM scouting_runs WHERE execution_id IS NULL AND workflow_run_id IS NOT NULL
     ) manual WHERE requested_at > clock_timestamp() - interval '30 minutes'`,
  );
  return state.until;
}

export async function getScoutingStatus() {
  const client = database();
  const [active, cooldownUntil] = await Promise.all([
    hasActiveScouting(client).catch((error) => {
      console.error("Could not check scouting workflow status", error);
      return true;
    }),
    getCooldownUntil(client),
  ]);
  return { active, cooldownUntil };
}

export async function lastSuccessfulFetches() {
  const { rows } = await database().query<{ source: ScoutingSource; board_token: string; checked_at: Date }>(
    `SELECT source, board_token, max(source_checked_at) AS checked_at FROM scouting_runs
     WHERE status = 'succeeded' AND source_checked_at IS NOT NULL GROUP BY source, board_token`,
  );
  return rows;
}

export async function startScoutingExecution(
  id: string,
  scheduleExecutionId: string | null,
  sources: SourceRun[],
  launch: () => Promise<string>,
) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query(lockScouting);
    if (scheduleExecutionId) {
      const { rowCount } = await client.query(
        "SELECT 1 FROM scouting_executions WHERE schedule_execution_id = $1", [scheduleExecutionId],
      );
      if (rowCount) {
        await client.query("COMMIT");
        return "duplicate";
      }
    }
    const active = await hasActiveScouting(client);
    const blocked = active ? "active" : !scheduleExecutionId && await getCooldownUntil(client) ? "cooldown" : null;
    if (blocked) {
      await client.query("COMMIT");
      return blocked;
    }

    // The workflow waits for this transaction before it can touch a source.
    const workflowId = await launch();
    await client.query(
      "INSERT INTO scouting_executions (id, workflow_run_id, schedule_execution_id) VALUES ($1, $2, $3)",
      [id, workflowId, scheduleExecutionId],
    );
    await client.query(
      `INSERT INTO scouting_runs (execution_id, id, source, board_token)
       SELECT $1, input.id, input.source, input."boardToken"
       FROM jsonb_to_recordset($2::jsonb) AS input(id uuid, source text, "boardToken" text)`,
      [id, JSON.stringify(sources)],
    );
    await client.query("COMMIT");
    return "started";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function beginExecution(id: string, workflowId: string) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");
    await client.query(lockScouting);
    const { rowCount } = await client.query(
      "SELECT 1 FROM scouting_executions WHERE id = $1 AND workflow_run_id = $2 AND finished_at IS NULL", [id, workflowId],
    );
    await client.query("COMMIT");
    return rowCount === 1;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function finishExecution(id: string, client: Pool | PoolClient = database()) {
  await client.query(
    `WITH finished AS (
       UPDATE scouting_executions SET finished_at = now() WHERE id = $1 AND finished_at IS NULL RETURNING id
     )
     ${settleSource} WHERE execution_id IN (SELECT id FROM finished) AND ${unfinishedSource}`,
    [id],
  );
}

export async function beginSource(id: string) {
  const { rowCount } = await database().query(
    "UPDATE scouting_runs SET status = 'running' WHERE id = $1 AND status IN ('queued', 'running')", [id],
  );
  return rowCount === 1;
}

export async function finishScoutingRun(id: string, source: ScoutingSource, boardToken: string, outcome: SourceOutcome, match = false) {
  const client = await database().connect();
  try {
    await client.query("BEGIN");

    // Serialize posting updates and review decisions with cross-source grouping.
    await client.query(lockPostings);
    const run = await client.query<{ status: string; superseded: boolean }>(
      `SELECT run.status, EXISTS (
         SELECT 1 FROM scouting_runs newer
         WHERE newer.source = run.source AND newer.board_token = run.board_token
           AND newer.source_checked_at >= $3::timestamptz
       ) AS superseded
       FROM scouting_runs run
       WHERE run.id = $1 AND run.board_token = $2 AND run.source = $4 AND run.status IN ('queued', 'running')
       FOR UPDATE OF run`,
      [id, boardToken, outcome.checkedAt, source],
    );

    const current = run.rows[0];
    let assessmentPending = false;
    if (current) {
      const postings = "postings" in outcome ? outcome.postings : null;
      const failure = "failure" in outcome ? outcome.failure : null;
      const applied = current.status === "running" && !current.superseded;
      if (applied) {
        if (postings?.length) {
          await upsertPostings(client, source, boardToken, postings);
          await groupEmployerListings(client);
        }
        if (source !== "hacker-news" && postings) {
          await client.query(
            `UPDATE job_postings
             SET availability = CASE WHEN source_posting_id = ANY($2::text[]) THEN 'open' ELSE 'closed' END
             WHERE source = $3 AND source_board = $1
               AND availability <> CASE WHEN source_posting_id = ANY($2::text[]) THEN 'open' ELSE 'closed' END`,
            [boardToken, postings.map(({ source_posting_id }) => source_posting_id), source],
          );
        } else if (source !== "hacker-news") {
          await client.query(
            `UPDATE job_postings SET availability = 'needs_verification'
             WHERE source = $2 AND source_board = $1 AND availability = 'open'`,
            [boardToken, source],
          );
        }
      }

      assessmentPending = Boolean(applied && postings && match && (source === "greenhouse" || postings.length));
      const status = current.superseded && current.status === "running" ? "superseded" : postings ? "succeeded" : "failed";
      await client.query(
        `UPDATE scouting_runs SET status = $2, posting_count = $3, failure = $4,
            source_checked_at = $5, finished_at = now(), assessment_pending = $6 WHERE id = $1`,
        [id, status, postings?.length ?? null, failure, applied ? outcome.checkedAt : null, assessmentPending],
      );
    }
    await client.query("COMMIT");
    // A retried step may have committed intake before the workflow acknowledged it.
    if (!current) {
      const existing = await client.query<{ assessment_pending: boolean }>(
        "SELECT assessment_pending FROM scouting_runs WHERE id = $1", [id],
      );
      return existing.rows[0]?.assessment_pending ?? false;
    }
    return assessmentPending;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

async function upsertPostings(client: PoolClient, source: ScoutingSource, boardToken: string, postings: SourcePosting[]) {
  await client.query(
    `WITH incoming AS (
       SELECT posting.*, count(*) OVER (PARTITION BY source_url) AS roles_in_post
       FROM jsonb_to_recordset($2::jsonb) AS posting(
         source_posting_id text, source_url text, source_updated_at timestamptz, title text, location text,
         description_html text, company_name text, company_website text, employer_listing_urls text[]
       )
     ), input AS (
       SELECT coalesce(existing.source_posting_id, i.source_posting_id) AS source_posting_id,
         i.source_url, i.source_updated_at, i.title, i.location, i.description_html,
         i.company_name, i.company_website, coalesce(i.employer_listing_urls, '{}') AS employer_listing_urls
       FROM incoming i
       LEFT JOIN LATERAL (
         SELECT min(p.source_posting_id) AS source_posting_id FROM job_postings p
         WHERE $3 = 'hacker-news' AND p.source = 'hacker-news' AND p.source_board = $1
           AND p.source_url = i.source_url
         HAVING count(*) = 1 AND i.roles_in_post = 1 AND bool_and(
           cardinality(p.employer_listing_urls) = 0 OR cardinality(coalesce(i.employer_listing_urls, '{}')) = 0
           OR p.employer_listing_urls && i.employer_listing_urls
         )
       ) existing ON true
     ), missing AS MATERIALIZED (
       SELECT input.source_posting_id, gen_random_uuid() AS opportunity_id
       FROM input LEFT JOIN job_postings p
         ON p.source = $3 AND p.source_board = $1 AND p.source_posting_id = input.source_posting_id
       WHERE p.id IS NULL
     ), created AS (
       INSERT INTO opportunities (id) SELECT opportunity_id FROM missing RETURNING id
     )
     INSERT INTO job_postings (
       opportunity_id, source, source_board, source_posting_id, source_url, source_updated_at, title,
       location, description_html, company_name, company_website, employer_listing_urls
     )
     SELECT coalesce(created.id, p.opportunity_id), $3, $1, input.source_posting_id,
            input.source_url, input.source_updated_at, input.title, input.location,
            input.description_html, input.company_name, input.company_website, input.employer_listing_urls
     FROM input LEFT JOIN job_postings p
       ON p.source = $3 AND p.source_board = $1 AND p.source_posting_id = input.source_posting_id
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
       company_website = excluded.company_website,
       employer_listing_urls = excluded.employer_listing_urls
     WHERE job_postings.source_updated_at IS NULL
        OR excluded.source_updated_at IS NULL
        OR excluded.source_updated_at >= job_postings.source_updated_at`,
    [boardToken, JSON.stringify(postings), source],
  );
}

async function groupEmployerListings(client: PoolClient) {
  const { rows: employerPostings } = await client.query<{
    opportunity_id: string; source: ScoutingSource; source_url: string; source_board: string; source_posting_id: string;
  }>("SELECT opportunity_id, source, source_url, source_board, source_posting_id FROM job_postings WHERE source <> 'hacker-news'");
  const listings = employerPostings.flatMap(({ opportunity_id, source, source_url, source_board, source_posting_id }) => {
    const urls = [employerListingUrl(source_url)];
    if (source === "greenhouse") urls.push(greenhouseListingUrl(source_board, source_posting_id));
    return urls.map((url) => ({ url, opportunity_id }));
  });
  const { rows: groups } = await client.query<{ employer_id: string; hacker_news_ids: string[]; keep_id: string }>(
    `WITH verified AS (
       SELECT url, min(opportunity_id::text)::uuid AS opportunity_id
       FROM jsonb_to_recordset($1::jsonb) AS listing(url text, opportunity_id uuid)
       GROUP BY url HAVING count(DISTINCT opportunity_id) = 1
     ), matches AS (
       SELECT hn.opportunity_id AS hacker_news_id, min(v.opportunity_id::text)::uuid AS employer_id
       FROM verified v
       JOIN job_postings hn ON hn.employer_listing_urls @> ARRAY[v.url] AND hn.source = 'hacker-news'
       WHERE NOT EXISTS (
         SELECT 1 FROM job_postings p WHERE p.opportunity_id = hn.opportunity_id AND p.source <> 'hacker-news'
       )
       GROUP BY hn.opportunity_id HAVING count(DISTINCT v.opportunity_id) = 1
         AND count(DISTINCT v.url) = max(cardinality(hn.employer_listing_urls))
     )
     SELECT m.employer_id, array_agg(DISTINCT m.hacker_news_id) AS hacker_news_ids,
       (array_agg(p.opportunity_id ORDER BY p.first_seen_at, p.opportunity_id))[1] AS keep_id
     FROM matches m
     JOIN job_postings p ON p.opportunity_id IN (m.employer_id, m.hacker_news_id)
     GROUP BY m.employer_id`,
    [JSON.stringify(listings)],
  );

  for (const { employer_id, hacker_news_ids, keep_id } of groups) {
    const losers = [employer_id, ...hacker_news_ids].filter((id) => id !== keep_id);
    await client.query("UPDATE job_postings SET opportunity_id = $1 WHERE opportunity_id = ANY($2::uuid[])", [keep_id, losers]);
    // Keep the most recent explicit decision if both Opportunities were reviewed.
    await client.query(
      `INSERT INTO review_decisions (job_seeker_id, opportunity_id, decision, decided_at)
       SELECT DISTINCT ON (job_seeker_id) job_seeker_id, $1, decision, decided_at
       FROM review_decisions WHERE opportunity_id = ANY($2::uuid[])
       ORDER BY job_seeker_id, decided_at DESC, opportunity_id
       ON CONFLICT (job_seeker_id, opportunity_id) DO UPDATE
         SET decision = excluded.decision, decided_at = excluded.decided_at
       WHERE excluded.decided_at > review_decisions.decided_at`,
      [keep_id, losers],
    );
    await client.query(
      "UPDATE opportunities SET merged_into = $1 WHERE id = ANY($2::uuid[]) OR merged_into = ANY($2::uuid[])",
      [keep_id, losers],
    );
  }
}
