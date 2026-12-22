import { randomUUID } from "node:crypto";
import { start } from "workflow/api";
import { scout, type ScoutTarget } from "../workflows/scout";
import { startScoutingExecution } from "./db";
import { configuredBoard } from "./greenhouse";
import { hiringAccount } from "./hacker-news";

export function configuredScoutingSources() {
  const board = configuredBoard();
  const sources = [{ source: "hacker-news", boardToken: hiringAccount, label: "Hacker News" }] as const;
  return board ? [...sources, { source: "greenhouse", boardToken: board.token, label: "Greenhouse", board }] as const : sources;
}

export async function startScouting(scheduleExecutionId: string | null = null) {
  const id = randomUUID();
  const targets: ScoutTarget[] = configuredScoutingSources().map((source) => ({ ...source, id: randomUUID() }));
  return startScoutingExecution(id, scheduleExecutionId, targets, async () => (await start(scout, [id, targets])).runId);
}
