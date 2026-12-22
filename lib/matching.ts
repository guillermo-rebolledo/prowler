import { finishMatchingCall, getMatchingContext, getOpportunity, reserveMatchingCall } from "./db";
import { assessmentRequest, inputTokenCost, matchingInput, maxOutputTokens, outputTokenCost, readAssessmentResponse } from "./fit";

function retryUntil(header: string | null) {
  const now = Date.now();
  const time = header && /^\d+$/.test(header) ? now + Number(header) * 1000 : Date.parse(header ?? "");
  return new Date(Number.isFinite(time) && time > now ? time : now + 60_000);
}

export async function assessOpportunity(id: string) {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) return "paused";
  const [opportunity, context] = await Promise.all([getOpportunity(id), getMatchingContext()]);
  if (!opportunity || opportunity.availability === "closed") return "skip";

  const match = matchingInput(opportunity, context);
  if (!match) return "skip";

  const body = assessmentRequest(match.input);
  // Reserve using UTF-8 bytes and framing overhead as a conservative input token estimate.
  const inputTokens = Buffer.byteLength(body) + 256;
  const reservation = await reserveMatchingCall(opportunity.id, match.key, inputTokens + maxOutputTokens,
    inputTokens * inputTokenCost + maxOutputTokens * outputTokenCost);
  if (reservation.status !== "reserved") return reservation.status;

  const result: Parameters<typeof finishMatchingCall>[1] = {};
  let paused = false;
  try {
    const origin = process.env.NODE_ENV === "development" && !process.env.VERCEL ? process.env.OPENAI_API_ORIGIN : undefined;
    const response = await fetch(new URL("/v1/responses", origin ?? "https://api.openai.com"), {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(20_000),
    });
    if (response.ok) {
      const { assessment, usage } = readAssessmentResponse(await response.json(), match.input);
      result.assessment = assessment;
      if (usage) {
        result.tokens = usage.input_tokens + usage.output_tokens;
        result.cost = usage.input_tokens * inputTokenCost + usage.output_tokens * outputTokenCost;
      }
    } else if (response.status === 429 || response.status >= 500 || response.status === 401 || response.status === 403) {
      result.retryAfter = retryUntil(response.headers.get("retry-after"));
      paused = true;
    }
  } catch {
    result.retryAfter = retryUntil(null);
    paused = true;
  }
  await finishMatchingCall(reservation.id, result);
  return paused ? "paused" : "done";
}
