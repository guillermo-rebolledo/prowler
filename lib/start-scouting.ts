import { randomUUID } from "node:crypto";
import { start } from "workflow/api";
import { scout, type ScoutTarget } from "../workflows/scout";
import { startScoutingExecution } from "./db";
import { configuredEmployerBoards } from "./employer-boards";
import { configuredBoard } from "./greenhouse";
import { hiringAccount } from "./hacker-news";

export function configuredScoutingSources() {
  const board = configuredBoard();
  return [
    { source: "hacker-news", boardToken: hiringAccount, label: "Hacker News" } as const,
    ...(board ? [{ source: "greenhouse", boardToken: board.token, label: "Greenhouse", board } as const] : []),
    ...configuredEmployerBoards("lever", process.env.LEVER_BOARDS),
    ...configuredEmployerBoards("ashby", process.env.ASHBY_BOARDS),
  ];
}

export async function startScouting(scheduleExecutionId: string | null = null) {
  const id = randomUUID();
  const targets: ScoutTarget[] = configuredScoutingSources().map((source) => ({ ...source, id: randomUUID() }));
  return startScoutingExecution(id, scheduleExecutionId, targets, async () => (await start(scout, [id, targets])).runId);
}
