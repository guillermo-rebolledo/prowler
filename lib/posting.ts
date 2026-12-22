export type SourcePosting = {
  source_posting_id: string;
  source_url: string;
  source_updated_at: string | null;
  title: string;
  location: string | null;
  description_html: string;
  company_name: string;
  company_website: string | null;
  employer_listing_url?: string;
};

export type SourceOutcome = { checkedAt: string } & ({ postings: SourcePosting[] } | { failure: string });

export function employerListingUrl(value: string) {
  const url = new URL(value);
  const greenhouse = /^(?:job-boards|boards)\.(?:eu\.)?greenhouse\.io$/.test(url.hostname)
    && /^\/([a-z\d_-]+)\/jobs\/(\d+)\/?$/i.exec(url.pathname);
  if (greenhouse && !url.port) return `https://job-boards.greenhouse.io/${greenhouse[1].toLowerCase()}/jobs/${greenhouse[2]}`;

  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^gh_src$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}
