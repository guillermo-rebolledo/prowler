import { getWorkflowMetadata } from "workflow";
import { beginRun, finishGreenhouseRun, listMatchableOpportunityIds, markAssessmentFinished } from "../lib/db";
import { fetchGreenhouse, type GreenhouseBoard } from "../lib/greenhouse";
import { assessOpportunity } from "../lib/matching";

export async function scoutGreenhouse(id: string, board: GreenhouseBoard) {
  "use workflow";
  let shouldAssess = false;
  try {
    if (await markRunning(id, board.token, getWorkflowMetadata().workflowRunId)) {
      shouldAssess = await scoutBoard(id, board);
    }
  } catch (error) {
    await markFailed(id, board.token);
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

async function markRunning(id: string, boardToken: string, workflowRunId: string) {
  "use step";
  return beginRun(id, boardToken, workflowRunId);
}

async function scoutBoard(id: string, board: GreenhouseBoard) {
  "use step";
  return finishGreenhouseRun(id, board.token, await fetchGreenhouse(board), Boolean(process.env.OPENAI_API_KEY));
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

async function markFailed(id: string, boardToken: string) {
  "use step";
  await finishGreenhouseRun(id, boardToken, {
    checkedAt: new Date().toISOString(),
    failure: "Scouting could not finish. See the workflow run for details.",
  });
}
