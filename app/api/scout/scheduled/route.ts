import { handleCallback } from "@vercel/queue";
import { z } from "zod";
import { startScouting } from "@/lib/start-scouting";

const scheduledRun = z.object({ executionId: z.string().min(1).max(200) });

export const POST = handleCallback(async (message) => {
  const { executionId } = scheduledRun.parse(message);
  if (await startScouting(executionId) === "active") {
    throw new Error("Scouting is already active.");
  }
}, { retry: () => ({ afterSeconds: 60 }) });
