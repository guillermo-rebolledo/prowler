"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { start } from "workflow/api";
import { z } from "zod";
import { recordStart, reviewOpportunity } from "../lib/db";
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

const reviewDecision = z.enum(["saved", "dismissed", "later"]);

export async function review(id: string, form: FormData) {
  const decision = reviewDecision.safeParse(form.get("decision"));
  if (!z.uuid().safeParse(id).success || !decision.success) return;

  await reviewOpportunity(id, decision.data);
  refresh();
}
