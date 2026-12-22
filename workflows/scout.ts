import { getWorkflowMetadata } from "workflow";
import { beginRun, finishScoutingRun, listMatchableOpportunityIds, markAssessmentFinished } from "../lib/db";
import { fetchGreenhouse, type GreenhouseBoard } from "../lib/greenhouse";
import { fetchHackerNews } from "../lib/hacker-news";
import { assessOpportunity } from "../lib/matching";

export type ScoutTarget = { source: "greenhouse"; board: GreenhouseBoard } | { source: "hacker-news" };

export function sourceToken(target: ScoutTarget) {
  return target.source === "greenhouse" ? target.board.token : "whoishiring";
}

export async function scoutSource(id: string, target: ScoutTarget) {
  "use workflow";
  let shouldAssess = false;
  try {
    if (await markRunning(id, target, getWorkflowMetadata().workflowRunId)) {
      shouldAssess = await scout(id, target);
    }
  } catch (error) {
    await markFailed(id, target);
    throw error;
  }

  if (shouldAssess) {
    try {
      await assessKnownOpportunities();
    } finally {
      await finishAssessment(id);
    }
  }
}

export async function reassessOpportunities() {
  "use workflow";
  await assessKnownOpportunities();
}

async function assessKnownOpportunities() {
  for (const id of await matchableOpportunities()) {
    if (await matchOpportunity(id) === "paused") break;
  }
}

async function markRunning(id: string, target: ScoutTarget, workflowRunId: string) {
  "use step";
  return beginRun(id, target.source, sourceToken(target), workflowRunId);
}

async function scout(id: string, target: ScoutTarget) {
  "use step";
  const outcome = target.source === "greenhouse" ? await fetchGreenhouse(target.board) : await fetchHackerNews();
  return finishScoutingRun(id, target.source, sourceToken(target), outcome, Boolean(process.env.OPENAI_API_KEY));
}

async function matchableOpportunities() {
  "use step";
  return listMatchableOpportunityIds();
}

async function matchOpportunity(id: string) {
  "use step";
  return assessOpportunity(id);
}

async function finishAssessment(id: string) {
  "use step";
  await markAssessmentFinished(id);
}

async function markFailed(id: string, target: ScoutTarget) {
  "use step";
  await finishScoutingRun(id, target.source, sourceToken(target), {
    checkedAt: new Date().toISOString(),
    failure: "Scouting could not finish. See the workflow run for details.",
  });
}
