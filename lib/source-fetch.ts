import { getStepMetadata, RetryableError } from "workflow";

export async function fetchSource(url: string, name: string) {
  let response: Response;
  try {
    response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  } catch {
    throw retrySource(`${name} could not be reached.`);
  }
  if (response.status === 408 || response.status === 429 || response.status >= 500) {
    throw retrySource(`${name} returned HTTP ${response.status}.`, response.headers.get("Retry-After"));
  }
  return response;
}

export async function sourceJson(response: Response, name: string): Promise<unknown> {
  try {
    return await response.json();
  } catch (error) {
    if (error instanceof SyntaxError) return undefined;
    throw retrySource(`${name} could not be read.`);
  }
}

function retrySource(message: string, header: string | null = null) {
  const now = Date.now();
  const backoff = now + 1_000 * 2 ** (getStepMetadata().attempt - 1);
  const retryAt = header && /^\d+$/.test(header) ? now + Number(header) * 1_000 : Date.parse(header ?? "");
  return new RetryableError(message, {
    retryAfter: new Date(Number.isFinite(new Date(retryAt).getTime()) ? Math.max(backoff, retryAt) : backoff),
  });
}
