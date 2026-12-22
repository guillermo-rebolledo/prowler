"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { reviewOpportunity } from "../lib/db";
import { startScouting } from "../lib/start-scouting";

export async function scoutNow() {
  try {
    await startScouting();
  } catch (error) {
    console.error("Could not start scouting workflow", error);
    return "Scouting could not start. Try again.";
  }
  refresh();
  return null;
}

const reviewDecision = z.enum(["saved", "dismissed", "later"]);

export async function review(id: string, form: FormData) {
  const decision = reviewDecision.safeParse(form.get("decision"));
  if (!z.uuid().safeParse(id).success || !decision.success) return;

  await reviewOpportunity(id, decision.data);
  refresh();
}
