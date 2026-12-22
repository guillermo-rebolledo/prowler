import { getWorkflowMetadata } from "workflow";
import { beginRun, completeGreenhouseRun, failRun } from "../lib/db";
import { fetchGreenhouse, type GreenhouseBoard } from "../lib/greenhouse";

export async function scoutGreenhouse(id: string, board: GreenhouseBoard) {
  "use workflow";
  try {
    if (await markRunning(id, board.token, getWorkflowMetadata().workflowRunId)) {
      await scoutBoard(id, board);
    }
  } catch (error) {
    await markFailed(id);
    throw error;
  }
}

async function markRunning(id: string, boardToken: string, workflowRunId: string) {
  "use step";
  return beginRun(id, boardToken, workflowRunId);
}

async function scoutBoard(id: string, board: GreenhouseBoard) {
  "use step";
  const result = await fetchGreenhouse(board);
  if (result.failure) {
    await failRun(id, result.failure);
    return;
  }

  await completeGreenhouseRun(id, board.token, result.postings);
}

async function markFailed(id: string) {
  "use step";
  await failRun(id, "Scouting could not finish. See the workflow run for details.");
}
