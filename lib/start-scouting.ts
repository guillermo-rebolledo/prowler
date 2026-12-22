import { randomUUID } from "node:crypto";
import { start } from "workflow/api";
import { scout, type ScoutTarget } from "../workflows/scout";
import { startScoutingExecution } from "./db";
import { configuredBoard } from "./greenhouse";

export async function startScouting(scheduleExecutionId: string | null = null) {
  const id = randomUUID();
  const board = configuredBoard();
  const targets: ScoutTarget[] = [{ id: randomUUID(), source: "hacker-news", boardToken: "whoishiring" }];
  if (board) targets.push({ id: randomUUID(), source: "greenhouse", boardToken: board.token, board });
  return startScoutingExecution(id, scheduleExecutionId, targets, async () => (await start(scout, [id, targets])).runId);
}
