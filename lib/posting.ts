export type SourcePosting = {
  source_posting_id: string;
  source_url: string;
  source_updated_at: string | null;
  title: string;
  location: string | null;
  description_html: string;
  company_name: string;
  company_website: string | null;
  employer_listing_urls?: string[];
};

export type SourceOutcome = { checkedAt: string } & ({ postings: SourcePosting[] } | { failure: string });

export function employerListingUrl(value: string) {
  const url = new URL(value);
  const greenhouse = /^(?:job-boards|boards)\.(eu\.)?greenhouse\.io$/.exec(url.hostname);
  const job = /^\/([a-z\d_-]+)\/jobs\/(\d+)\/?$/i.exec(url.pathname);
  if (greenhouse && job && !url.port) {
    return greenhouseListingUrl(job[1], job[2], greenhouse[1]);
  }

  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^gh_src$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}


export function greenhouseListingUrl(board: string, postingId: string, region = "") {
  return `https://job-boards.${region}greenhouse.io/${board.toLowerCase()}/jobs/${postingId}`;
}
