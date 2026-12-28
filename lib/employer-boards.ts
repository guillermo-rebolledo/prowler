import { escapeText } from "entities";
import { z } from "zod";
import { sanitizeDescription, type SourceOutcome, type SourcePosting } from "./posting";
import { fetchSource, sourceJson } from "./source-fetch";

export type EmployerBoardSource = "lever" | "ashby";

export const sourceLabels = {
  "hacker-news": "Hacker News",
  greenhouse: "Greenhouse",
  lever: "Lever",
  ashby: "Ashby",
} as const;

const boardSlug = /^[a-z0-9][a-z0-9_-]*$/i;
const boardNames = z.record(z.string(), z.string().trim().min(1));
const listingUrl = z.url({ protocol: /^https?$/, normalize: true });

export function configuredEmployerBoards(source: EmployerBoardSource, setting: string | undefined) {
  if (!setting?.trim()) return { boards: [] };
  const variable = source === "lever" ? "LEVER_BOARDS" : "ASHBY_BOARDS";
  let value: unknown;
  try {
    value = JSON.parse(setting);
  } catch {
    return { boards: [], warning: `${variable} must be a JSON object mapping board slugs to employer names.` };
  }
  const parsed = boardNames.safeParse(value);
  if (!parsed.success) return { boards: [], warning: `${variable} must map board slugs to employer names.` };

  const entries = Object.entries(parsed.data);
  if (entries.some(([token]) => !boardSlug.test(source === "lever" ? token.replace(/^eu\//, "") : token))) {
    return { boards: [], warning: `${variable} contains an invalid board slug.` };
  }

  return { boards: entries.map(([boardToken, companyName]) => ({
    source, boardToken, companyName, label: sourceLabels[source],
  })) };
}

const leverJobs = z.array(z.object({
  id: z.string().min(1),
  text: z.string().trim().min(1),
  hostedUrl: listingUrl,
  categories: z.object({ location: z.string().nullish() }),
  description: z.string().nullish(),
  lists: z.array(z.object({ text: z.string(), content: z.string() })).nullish(),
  additional: z.string().nullish(),
}));

const ashbyJobs = z.object({
  jobs: z.array(z.object({
    title: z.string().trim().min(1),
    location: z.string().nullish(),
    jobUrl: listingUrl.refine((url) => Boolean(jobIdFromUrl(url))),
    descriptionHtml: z.string().nullish(),
    isListed: z.boolean(),
  })),
});

function jobIdFromUrl(url: string) {
  return new URL(url).pathname.split("/").filter(Boolean).at(-1);
}

export async function fetchEmployerBoard(
  source: EmployerBoardSource, boardToken: string, companyName: string,
): Promise<SourceOutcome> {
  const local = process.env.NODE_ENV === "development" && !process.env.VERCEL;
  const label = sourceLabels[source];
  const failure = (message: string) => ({ checkedAt: new Date().toISOString(), failure: message });
  const postings: SourcePosting[] = [];

  if (source === "lever") {
    const eu = boardToken.startsWith("eu/");
    const origin = (local ? process.env.LEVER_API_ORIGIN : undefined)
      ?? (eu ? "https://api.eu.lever.co" : "https://api.lever.co");
    const slug = eu ? boardToken.slice(3) : boardToken;
    const pageSize = 100;
    const seen = new Set<string>();
    for (let skip = 0; ; skip += pageSize) {
      const response = await fetchSource(`${origin}/v0/postings/${slug}?mode=json&limit=${pageSize}&skip=${skip}`, label);
      if (!response.ok) return failure(`${label} returned HTTP ${response.status}.`);
      const page = leverJobs.safeParse(await sourceJson(response, label));
      if (!page.success) return failure(`${label} returned an invalid response.`);

      for (const job of page.data) {
        if (seen.has(job.id)) return failure(`${label} returned duplicate posting IDs.`);
        seen.add(job.id);
        const lists = job.lists?.map(({ text, content }) => `<h3>${escapeText(text)}</h3><ul>${content}</ul>`) ?? [];
        postings.push({
          source_posting_id: job.id,
          source_url: job.hostedUrl,
          source_updated_at: null,
          title: job.text,
          location: job.categories.location || null,
          description_html: sanitizeDescription([job.description, ...lists, job.additional]
            .filter(Boolean).map((part) => `<div>${part}</div>`).join("")),
          company_name: companyName,
          company_website: null,
        });
      }
      if (page.data.length < pageSize) break;
    }
  } else {
    const origin = (local ? process.env.ASHBY_API_ORIGIN : undefined) ?? "https://api.ashbyhq.com";
    const response = await fetchSource(`${origin}/posting-api/job-board/${boardToken}`, label);
    if (!response.ok) return failure(`${label} returned HTTP ${response.status}.`);
    const board = ashbyJobs.safeParse(await sourceJson(response, label));
    if (!board.success) return failure(`${label} returned an invalid response.`);

    for (const job of board.data.jobs) {
      if (!job.isListed) continue;
      postings.push({
        source_posting_id: jobIdFromUrl(job.jobUrl)!,
        source_url: job.jobUrl,
        source_updated_at: null,
        title: job.title,
        location: job.location || null,
        description_html: sanitizeDescription(job.descriptionHtml ?? ""),
        company_name: companyName,
        company_website: null,
      });
    }
    if (new Set(postings.map((job) => job.source_posting_id)).size !== postings.length) {
      return failure(`${label} returned duplicate posting IDs.`);
    }
  }
  return { checkedAt: new Date().toISOString(), postings };
}
