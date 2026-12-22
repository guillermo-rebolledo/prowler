import { getWorkflowMetadata } from "workflow";
import { beginRun, finishGreenhouseRun } from "../lib/db";
import { fetchGreenhouse, type GreenhouseBoard } from "../lib/greenhouse";

export async function scoutGreenhouse(id: string, board: GreenhouseBoard) {
  "use workflow";
  try {
    if (await markRunning(id, board.token, getWorkflowMetadata().workflowRunId)) {
      await scoutBoard(id, board);
    }
  } catch (error) {
    await markFailed(id, board.token);
    throw error;
  }
}

async function markRunning(id: string, boardToken: string, workflowRunId: string) {
  "use step";
  return beginRun(id, boardToken, workflowRunId);
}

async function scoutBoard(id: string, board: GreenhouseBoard) {
  "use step";
  await finishGreenhouseRun(id, board.token, await fetchGreenhouse(board));
}

async function markFailed(id: string, boardToken: string) {
  "use step";
  await finishGreenhouseRun(id, boardToken, {
    checkedAt: new Date().toISOString(),
    failure: "Scouting could not finish. See the workflow run for details.",
  });
}
