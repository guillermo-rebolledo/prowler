import { start } from "workflow/api";
import { reassessOpportunities } from "../workflows/scout";

export async function requestReassessment() {
  if (!process.env.OPENAI_API_KEY) return;
  try {
    await start(reassessOpportunities);
  } catch {
    console.error("Could not start fit reassessment. The next scouting run can reassess these opportunities.");
  }
}
