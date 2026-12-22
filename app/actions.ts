"use server";

import { randomUUID } from "node:crypto";
import { refresh } from "next/cache";
import { start } from "workflow/api";
import { z } from "zod";
import { recordStart, reviewOpportunity } from "../lib/db";
import { configuredBoard } from "../lib/greenhouse";
import { scoutSource, sourceToken, type ScoutTarget } from "../workflows/scout";

export async function scoutNow() {
  const board = configuredBoard();
  const targets: ScoutTarget[] = [{ source: "hacker-news" }];
  if (board) targets.push({ source: "greenhouse", board });

  await Promise.all(targets.map(startScout));
  refresh();
}

async function startScout(target: ScoutTarget) {
  const id = randomUUID();
  let workflowRunId: string | null = null;
  try {
    const run = await start(scoutSource, [id, target]);
    workflowRunId = run.runId;
  } catch (error) {
    console.error("Could not start scouting workflow", error);
  }

  await recordStart(id, target.source, sourceToken(target), workflowRunId);
}

const reviewDecision = z.enum(["saved", "dismissed", "later"]);

export async function review(id: string, form: FormData) {
  const decision = reviewDecision.safeParse(form.get("decision"));
  if (!z.uuid().safeParse(id).success || !decision.success) return;

  await reviewOpportunity(id, decision.data);
  refresh();
}
