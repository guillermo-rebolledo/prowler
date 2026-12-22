import { z } from "zod";

const login = z.string().trim().regex(/^[a-z\d](?:[a-z\d]|-(?=[a-z\d])){0,38}$/i);
const reposResponse = z.array(z.object({
  name: z.string().trim().min(1),
  html_url: z.url({ protocol: /^https$/, normalize: true }),
  description: z.string().nullish(),
  language: z.string().nullish(),
  fork: z.boolean(),
  private: z.boolean(),
}));

export type GithubRepository = z.infer<typeof reposResponse>[number];
export type GithubOutcome = { repositories: GithubRepository[] } | { failure: string };

export function githubLogin(value: unknown) {
  const parsed = login.safeParse(value);
  return parsed.success ? parsed.data : null;
}

/**
 * Public repositories the login owns, newest activity first. Unauthenticated, so GitHub
 * rate-limits by IP.
 * ponytail: one page of 100. Follow the Link header if a job seeker owns more than that.
 */
export async function fetchRepositories(owner: string): Promise<GithubOutcome> {
  const origin = process.env.NODE_ENV === "development" && !process.env.VERCEL
    ? process.env.GITHUB_API_ORIGIN
    : undefined;
  const url = `${origin ?? "https://api.github.com"}/users/${encodeURIComponent(owner)}/repos?per_page=100&sort=updated&type=owner`;

  const response = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
    headers: { Accept: "application/vnd.github+json", "User-Agent": "prowler" },
  }).catch(() => null);

  if (!response) return { failure: "GitHub could not be reached." };
  if (!response.ok) return { failure: `GitHub returned HTTP ${response.status}.` };

  const parsed = reposResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) return { failure: "GitHub returned an invalid response." };

  return { repositories: parsed.data.filter((repository) => !repository.fork && !repository.private) };
}

export function repositoryLabel({ name, language }: GithubRepository) {
  return language ? `${name} · ${language}` : name;
}
