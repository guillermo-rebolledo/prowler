import sanitizeHtml from "sanitize-html";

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

export const employerBoardHost = /^(?:(?:job-boards|boards)\.(?:eu\.)?greenhouse\.io|jobs\.(?:(?:eu\.)?lever\.co|ashbyhq\.com))$/;

export function sanitizeDescription(html: string) {
  return sanitizeHtml(html, {
    allowedTags: ["h2", "h3", "h4", "h5", "p", "div", "br", "strong", "b", "em", "i", "ul", "ol", "li", "blockquote", "table", "thead", "tbody", "tr", "th", "td", "a"],
    allowedAttributes: { a: ["href"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
  });
}

export function employerListingUrl(value: string) {
  const url = new URL(value);
  const greenhouse = /^(?:job-boards|boards)\.(eu\.)?greenhouse\.io$/.exec(url.hostname);
  const job = /^\/([a-z\d_-]+)\/jobs\/(\d+)\/?$/i.exec(url.pathname);
  if (greenhouse && job && !url.port) {
    return greenhouseListingUrl(job[1], job[2], greenhouse[1]);
  }
  const hostedJob = /^\/([a-z\d_-]+\/[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12})(?:\/(?:apply|application))?\/?$/i.exec(url.pathname);
  if (!greenhouse && employerBoardHost.test(url.hostname) && hostedJob && !url.port) {
    return `https://${url.hostname}/${hostedJob[1]}`;
  }

  for (const key of [...url.searchParams.keys()]) {
    if (/^utm_|^gh_src$/i.test(key)) url.searchParams.delete(key);
  }
  return url.href;
}

export function greenhouseListingUrl(board: string, postingId: string, region = "") {
  return `https://job-boards.${region}greenhouse.io/${board.toLowerCase()}/jobs/${postingId}`;
}
