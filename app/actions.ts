"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { start } from "workflow/api";
import { z } from "zod";
import { recordStart, saveOpportunity } from "../lib/db";
import { configuredBoard } from "../lib/greenhouse";
import { scoutGreenhouse } from "../workflows/scout";

export async function scoutNow() {
  const board = configuredBoard();
  if (!board) return;

  const id = randomUUID();
  let workflowRunId: string | null = null;
  try {
    const run = await start(scoutGreenhouse, [id, board]);
    workflowRunId = run.runId;
  } catch (error) {
    console.error("Could not start scouting workflow", error);
  }

  await recordStart(id, board.token, workflowRunId);
  refresh();
}

export async function save(id: string) {
  if (!z.uuid().safeParse(id).success) return;

  await saveOpportunity(id);
  refresh();
}
