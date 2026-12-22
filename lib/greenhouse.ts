import { decodeHTML } from "entities";
import sanitizeHtml from "sanitize-html";
import { z } from "zod";

const httpUrl = z.url({ protocol: /^https?$/, normalize: true });
const boardToken = z.string().trim().regex(/^[a-z0-9][a-z0-9_-]*$/i);
const boardResponse = z.object({ name: z.string().trim().min(1) });
const jobsResponse = z.object({
  jobs: z.array(z.object({
    id: z.number().int().positive(),
    title: z.string().trim().min(1),
    absolute_url: httpUrl,
    updated_at: z.iso.datetime({ offset: true }).nullish(),
    content: z.string().nullish(),
    internal_job_id: z.number().int().nullish(),
    location: z.object({ name: z.string() }).nullish(),
  })),
  meta: z.object({ total: z.number().int().nonnegative() }),
});

export function configuredBoard() {
  const token = boardToken.safeParse(process.env.GREENHOUSE_BOARD_TOKEN);
  const website = process.env.GREENHOUSE_COMPANY_WEBSITE?.trim();
  const companyWebsite = website ? httpUrl.safeParse(website) : null;
  if (!token.success || companyWebsite?.success === false) return null;

  return { token: token.data, companyWebsite: companyWebsite?.data ?? null };
}

export type GreenhouseBoard = NonNullable<ReturnType<typeof configuredBoard>>;

export type GreenhousePosting = {
  source_posting_id: string;
  source_url: string;
  source_updated_at: string | null;
  title: string;
  location: string | null;
  description_html: string;
  company_name: string;
  company_website: string | null;
};

export type GreenhouseOutcome = { checkedAt: string } & ({ postings: GreenhousePosting[] } | { failure: string });

async function readGreenhouse<T>(url: string, schema: z.ZodType<T>) {
  const response = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(15_000) });
  if (!response.ok) {
    if (response.status === 429 || response.status >= 500) {
      throw new Error(`Greenhouse returned HTTP ${response.status}.`);
    }

    return { failure: `Greenhouse returned HTTP ${response.status}.` } as const;
  }

  const parsed = schema.safeParse(await response.json().catch(() => null));
  return parsed.success
    ? { data: parsed.data } as const
    : { failure: "Greenhouse returned an invalid response." } as const;
}

export async function fetchGreenhouse(board: GreenhouseBoard): Promise<GreenhouseOutcome> {
  const localOrigin = process.env.NODE_ENV === "development" && !process.env.VERCEL
    ? process.env.GREENHOUSE_API_ORIGIN
    : undefined;
  const url = `${localOrigin ?? "https://boards-api.greenhouse.io"}/v1/boards/${board.token}`;
  const jobs = await readGreenhouse(`${url}/jobs?content=true`, jobsResponse);
  const checkedAt = new Date().toISOString();
  if (jobs.failure) return { checkedAt, failure: jobs.failure };

  const postingIds = new Set(jobs.data.jobs.map((job) => job.id));
  if (postingIds.size !== jobs.data.meta.total || postingIds.size !== jobs.data.jobs.length) {
    return { checkedAt, failure: "Greenhouse returned an incomplete job list." };
  }

  const organization = await readGreenhouse(url, boardResponse);
  if (organization.failure) return { checkedAt, failure: organization.failure };

  const postings: GreenhousePosting[] = jobs.data.jobs
    .filter((job) => job.internal_job_id !== null)
    .map((job) => {
      const content = job.content ?? "";
      return {
        source_posting_id: String(job.id),
        source_url: job.absolute_url,
        source_updated_at: job.updated_at ?? null,
        title: job.title,
        location: job.location?.name || null,
        description_html: sanitizeHtml(/<[a-z][^>]*>/i.test(content) ? content : decodeHTML(content), {
          allowedTags: ["h2", "h3", "h4", "h5", "p", "div", "br", "strong", "b", "em", "i", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "a"],
          allowedAttributes: { a: ["href"] },
          allowedSchemes: ["http", "https", "mailto"],
          allowProtocolRelative: false,
        }),
        company_name: organization.data.name,
        company_website: board.companyWebsite,
      };
    });

  return { checkedAt, postings };
}
