import { getWorkflowMetadata } from "workflow";
import {
  beginExecution, beginSource, finishExecution, finishScoutingRun, listMatchableOpportunityIds, markAssessmentFinished,
} from "../lib/db";
import { fetchGreenhouse, type GreenhouseBoard } from "../lib/greenhouse";
import { fetchEmployerBoard, type EmployerBoardSource } from "../lib/employer-boards";
import { fetchHiringComments, findHiringThread } from "../lib/hacker-news";
import { assessOpportunity } from "../lib/matching";
import type { SourceOutcome, SourcePosting } from "../lib/posting";

export type ScoutTarget = { id: string; boardToken: string } &
  ({ source: "greenhouse"; board: GreenhouseBoard } | { source: "hacker-news" }
    | { source: EmployerBoardSource; companyName: string });

export async function scout(id: string, targets: ScoutTarget[]) {
  "use workflow";
  if (!(await claimExecution(id, getWorkflowMetadata().workflowRunId))) return;

  try {
    const parallelSources = 4;
    let failed: PromiseRejectedResult | undefined;
    for (let offset = 0; offset < targets.length; offset += parallelSources) {
      const results = await Promise.allSettled(targets.slice(offset, offset + parallelSources).map(scoutSource));
      failed ??= results.find((result) => result.status === "rejected");
    }
    if (failed) throw failed.reason;
  } finally {
    await completeExecution(id);
  }
}

export async function reassessOpportunities() {
  "use workflow";
  await assessKnownOpportunities();
}

async function scoutSource(target: ScoutTarget) {
  if (!(await markRunning(target.id))) return;
  let outcome: SourceOutcome;
  try {
    switch (target.source) {
      case "greenhouse":
        outcome = await greenhouse(target.board);
        break;
      case "hacker-news":
        outcome = await hackerNews();
        break;
      default:
        outcome = await employerBoard(target.source, target.boardToken, target.companyName);
    }
  } catch {
    outcome = {
      checkedAt: new Date().toISOString(),
      failure: "Scouting could not finish after retries. See the workflow run for details.",
    };
  }
  if (await persistSource(target, outcome)) {
    try {
      await assessKnownOpportunities();
    } finally {
      await completeSourceAssessment(target.id);
    }
  }
}

async function hackerNews(): Promise<SourceOutcome> {
  const thread = await hiringThread();
  if (!thread.ids) return { checkedAt: new Date().toISOString(), failure: thread.failure };

  const batchSize = 16;
  const postings: SourcePosting[] = [];
  for (let offset = 0; offset < thread.ids.length; offset += batchSize) {
    const batch = await hiringComments(thread.threadId, thread.ids.slice(offset, offset + batchSize));
    if (!batch.postings) return { checkedAt: new Date().toISOString(), failure: batch.failure };
    postings.push(...batch.postings);
  }
  return { checkedAt: new Date().toISOString(), postings };
}

async function assessKnownOpportunities() {
  for (const id of await matchableOpportunities()) {
    if (await matchOpportunity(id) === "paused") break;
  }
}

async function claimExecution(id: string, workflowId: string) {
  "use step";
  return beginExecution(id, workflowId);
}

async function markRunning(id: string) {
  "use step";
  return beginSource(id);
}

async function greenhouse(board: GreenhouseBoard) {
  "use step";
  return fetchGreenhouse(board);
}

async function employerBoard(source: EmployerBoardSource, boardToken: string, companyName: string) {
  "use step";
  return fetchEmployerBoard(source, boardToken, companyName);
}

async function hiringThread() {
  "use step";
  return findHiringThread();
}

async function hiringComments(threadId: number, ids: number[]) {
  "use step";
  return fetchHiringComments(threadId, ids);
}

async function persistSource(target: ScoutTarget, outcome: SourceOutcome) {
  "use step";
  return finishScoutingRun(target.id, target.source, target.boardToken, outcome, Boolean(process.env.OPENAI_API_KEY));
}

async function matchableOpportunities() {
  "use step";
  return listMatchableOpportunityIds();
}

async function matchOpportunity(id: string) {
  "use step";
  return assessOpportunity(id);
}

async function completeExecution(id: string) {
  "use step";
  await finishExecution(id);
}

async function completeSourceAssessment(id: string) {
  "use step";
  await markAssessmentFinished(id);
}
