import { decodeHTML } from "entities";
import { RetryableError } from "workflow";
import sanitizeHtml from "sanitize-html";
import { z } from "zod";
import { employerListingUrl, type SourceOutcome, type SourcePosting } from "./posting";

const hiringAccount = "whoishiring";
const itemId = z.number().int().positive();
const item = z.object({
  id: itemId,
  type: z.string().optional(),
  by: z.string().optional(),
  parent: itemId.optional(),
  title: z.string().optional(),
  text: z.string().optional(),
  kids: z.array(itemId).optional(),
  deleted: z.boolean().optional(),
  dead: z.boolean().optional(),
}).nullable();

const hiringThread = /^Ask HN: Who is hiring\? \([A-Za-z]+ \d{4}\)$/i;
const roleName = /\b(?:engineers?|developers?|designers?|researchers?|scientists?|architects?|analysts?|managers?|directors?|specialists?|interns?|devops|sre|full[- ]stack|frontend|backend|founding cto|member of technical staff)\b/i;
const locationName = /\b(?:remote|on[- ]?site|hybrid)\b/i;
const email = /[a-z\d.!#$%&'*+/=?^_`{|}~-]+@[a-z\d-]+(?:\.[a-z\d-]+)+/i;
const applicationText = /\b(?:apply|application|send (?:your|us)|e-?mail|reach out|contact)\b/i;
const jobLink = /\b(?:jobs?|careers?|positions?|apply|openings?)\b/i;

class InvalidResponse extends Error {}

async function read<T>(path: string, schema: z.ZodType<T>) {
  const localOrigin = process.env.NODE_ENV === "development" && !process.env.VERCEL
    ? process.env.HACKER_NEWS_API_ORIGIN
    : undefined;
  const response = await fetch(`${localOrigin ?? "https://hacker-news.firebaseio.com"}/v0/${path}.json`, {
    cache: "no-store",
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const message = `Hacker News returned HTTP ${response.status}.`;
    if (response.status === 429 || response.status >= 500) {
      const raw = response.headers.get("Retry-After");
      const retryAt = raw && /^\d+$/.test(raw) ? Date.now() + Number(raw) * 1_000 : Date.parse(raw ?? "");
      throw new RetryableError(message, {
        retryAfter: Number.isFinite(retryAt) && retryAt > Date.now() ? new Date(retryAt) : "5s",
      });
    }
    throw new InvalidResponse(message);
  }

  const parsed = schema.safeParse(await response.json().catch(() => undefined));
  if (!parsed.success) throw new InvalidResponse("Hacker News returned an invalid response.");
  return parsed.data;
}

export async function fetchHackerNews(): Promise<SourceOutcome> {
  const checkedAt = new Date().toISOString();
  try {
    const { submitted } = await read(`user/${hiringAccount}`, z.object({ submitted: z.array(itemId) }));
    let thread: z.infer<typeof item> = null;
    // Hacker News IDs increase as items are published. Skip adjacent monthly threads for job seekers and freelancers.
    for (const id of submitted.toSorted((a, b) => b - a).slice(0, 12)) {
      const story = await read(`item/${id}`, item);
      if (story?.id === id && story.type === "story" && story.by === hiringAccount && !story.dead && !story.deleted
          && hiringThread.test(story.title ?? "")) {
        thread = story;
        break;
      }
    }
    if (!thread) return { checkedAt, failure: "Could not find the latest Hacker News hiring thread." };

    const postings: SourcePosting[] = [];
    const ids = [...new Set(thread.kids ?? [])];
    for (let offset = 0; offset < ids.length; offset += 16) {
      const batch = ids.slice(offset, offset + 16);
      const comments = await Promise.all(batch.map((id) => read(`item/${id}`, item)));
      for (const [index, comment] of comments.entries()) {
        if (comment?.id !== batch[index] || comment.type !== "comment" || comment.parent !== thread.id
            || comment.dead || comment.deleted || !comment.text) continue;
        postings.push(...extractRoles(comment.id, comment.text));
      }
    }
    return { checkedAt, postings };
  } catch (error) {
    if (error instanceof InvalidResponse) return { checkedAt, failure: error.message };
    throw error;
  }
}

function plain(html: string) {
  return decodeHTML(sanitizeHtml(html, { allowedTags: [], allowedAttributes: {} })).trim();
}

function links(html: string) {
  return [...html.matchAll(/<a href="([^"]+)">([\s\S]*?)<\/a>/g)].flatMap(([, href, label]) => {
    const url = URL.parse(decodeHTML(href));
    return url && !url.username && !url.password ? [{ url, label: plain(label) }] : [];
  });
}

function roleTitle(html: string) {
  const title = plain(html.replace(/<a href="[^"]*">(?:apply(?: here)?|https?:\/\/[^<]+)<\/a>/gi, ""))
    .replace(/^(?:roles?|positions?|jobs?)\s*:\s*/i, "")
    .replace(/^(?:[*•-]|\d+[.)])\s+|\s*[:–-]\s*$/g, "");
  if (title.length > 100 || !roleName.test(title) || locationName.test(title)
      || /[.!?]$|\b(?:we|you|our|your|hiring|looking|seeking|apply|company|team is)\b|https?:|@|[$€£]/i.test(title)) return null;
  return title;
}

function applicationLinks(html: string) {
  const text = plain(html);
  const urls = links(html).flatMap(({ url, label }) => {
    if (url.protocol === "mailto:" && email.test(url.pathname)) return [url.href];
    if (url.protocol !== "https:" && url.protocol !== "http:") return [];
    return jobLink.test(`${url.hostname}${url.pathname}`) || applicationText.test(label) || roleTitle(label)
      || applicationText.test(text.replace(label, "")) ? [url.href] : [];
  });
  const address = applicationText.test(text) ? text.match(email)?.[0] : null;
  if (address && !urls.some((url) => url.startsWith("mailto:"))) {
    const [local, domain] = address.split("@");
    urls.push(`mailto:${encodeURIComponent(local)}@${domain}`);
  }
  return [...new Set(urls)];
}

function splitTitles(html: string) {
  // Keep links and HTML entities intact while splitting lists of titles.
  return (html.match(/(?:<a\b[^>]*>[\s\S]*?<\/a>|&[a-z#\d]+;|[^,;•])+/gi) ?? []).flatMap((part) => {
    if (!/[()<>]/.test(part)) {
      const pairs = part.split(/\s+(?:&amp;|and)\s+/i).map((html) => ({ title: roleTitle(html), html }));
      if (pairs.length > 1 && pairs.every((pair) => pair.title !== null)) {
        return pairs.flatMap(({ title, html }) => title ? [{ title, html }] : []);
      }
    }
    const title = roleTitle(part);
    return title ? [{ title, html: part }] : [];
  });
}

function isGeneralApplication(url: string) {
  const { pathname, hostname, hash, search } = new URL(url);
  return !hash && !search && (/^\/(?:careers|jobs)\/?$/i.test(pathname)
    || (/^(?:jobs\.(?:ashbyhq|lever)\.com|(?:job-boards|boards)\.greenhouse\.io)$/.test(hostname) && /^\/[^/]+\/?$/.test(pathname)));
}

function roleListingLinks(html: string, title: string) {
  const text = plain(html).toLowerCase().replace(/^\d+[.)]\s+/, "");
  const rolePrefix = `${title.toLowerCase()}:`;
  const instruction = text.startsWith(rolePrefix) ? text.slice(rolePrefix.length).trimStart() : text;
  return links(html).flatMap(({ url, label }) => {
    if (!/^https?:$/.test(url.protocol)) return [];
    const listingUrl = employerListingUrl(url.href);
    if (isGeneralApplication(listingUrl)) return [];
    const linkText = label.toLowerCase();
    const directInstruction = /^(?:please )?apply(?: (?:at|here|via|on|online|using|through)|:|$)/.test(instruction)
      && !/^(?:please )?apply (?:via|using|through) (?:e-?mail|phone)/.test(instruction);
    if (linkText === title.toLowerCase() || instruction === url.href.toLowerCase()
        || (directInstruction && !/\b(?:unrelated|elsewhere|other (?:job|role|opening|position))\b/.test(linkText))) {
      return [listingUrl];
    }
    return [];
  });
}

function extractRoles(commentId: number, raw: string): SourcePosting[] {
  const html = sanitizeHtml(raw
    .replace(/\r?\n[ \t]*(?=(?:or|and)\s)/gi, " ")
    .replace(/<\/?(?:p|li|ul|ol|div|br|h[1-6])\b[^>]*>/gi, "\n"), {
    allowedTags: ["a", "strong", "b", "i", "em", "code"],
    allowedAttributes: { a: ["href"] },
    allowedSchemes: ["http", "https", "mailto"],
    allowProtocolRelative: false,
  });
  const [header, ...body] = html.split(/\n+/).map((line) => line.trim()).filter(Boolean);
  if (!header || /\b(?:my client|our client is|on behalf of (?:a|our) client|staffing agency)\b/i.test(plain(html))) return [];

  let fields = header.split(/\s*\|\s*|\s+[–—]\s+/);
  if (fields.length === 1) {
    const announcement = /^(?:we['’]re|we are|at) (.{1,100}?),\s+(?:and )?(?:we['’]re|we are) hiring (?:an? )?([^.!?]+)/i.exec(plain(header));
    if (announcement) fields = announcement.slice(1, 3).map((field) => sanitizeHtml(field, { allowedTags: [] }));
  }
  const company = plain(fields[0]).replace(/^(?:company|employer)\s*:\s*/i, "");
  if (fields.length < 2 || !company || company.length > 100 || /https?:|@|[.!?]$/.test(company)) return [];

  const roles = fields.slice(1).flatMap(splitTitles).map((role) => ({ ...role, details: [] as string[] }));
  const shared: string[] = [];
  let current = roles.length === 1 ? [...roles] : [];
  for (const line of body) {
    const text = plain(line);
    const candidates = splitTitles(line);
    const namedTitle = /^(?:\d+[.)]\s+)?([^:]+?):\s/.exec(text)?.[1].replace(/\s*\([^)]*[$€£][^)]*\)$/, "");
    const title = namedTitle && roleTitle(namedTitle);
    // Unqualified email instructions can apply to every explicitly advertised role.
    if (roles.length > 1 && /^(?:e-?mail|contact|send)\b/i.test(text) && applicationLinks(line).some((url) => url.startsWith("mailto:"))) {
      shared.push(line);
    } else if (title) {
      const sameTitle = roles.filter((role) => role.title.toLowerCase() === title.toLowerCase());
      const references = roleListingLinks(line, title);
      const existing = sameTitle.find((role) => role.details.length === 0)
        ?? sameTitle.find((role) => references.length === 0 || role.details
          .flatMap((detail) => roleListingLinks(detail, title)).some((url) => references.includes(url)));
      const role = existing ?? { title, html: "", details: [] };
      if (!existing) roles.push(role);
      role.details.push(line);
      current = [role];
    } else if (candidates.length && (applicationLinks(line).length || roleTitle(line) || /^roles?:/i.test(text))) {
      current = candidates.map((candidate) => {
        const existing = roles.find((role) => role.title.toLowerCase() === candidate.title.toLowerCase() && role.details.length === 0);
        if (existing && !applicationLinks(existing.html).length) {
          existing.details.push(candidate.html);
          return existing;
        }
        const role = { ...candidate, details: [] as string[] };
        roles.push(role);
        return role;
      });
    } else if (current.length === 1) {
      current[0].details.push(line);
    } else {
      shared.push(line);
    }
  }

  const context = fields.slice(1).filter((field) => !splitTitles(field).length);
  const sharedLinks = [
    ...[...context, ...shared].flatMap(applicationLinks),
    ...body.flatMap(applicationLinks).filter(isGeneralApplication),
  ];

  const location = fields.slice(1).map(plain).find((part) => locationName.test(part) || /^[^,]+, [A-Z]{2}$/.test(part)) ?? null;
  const companyWebsite = fields.flatMap(links).find(({ url, label }) =>
    /^https?:$/.test(url.protocol) && !jobLink.test(`${url.hostname}${url.pathname}`)
      && (url.pathname === "/" || label.toLowerCase() === company.toLowerCase()))?.url.href ?? null;
  const counts = new Map<string, number>();
  return roles.flatMap(({ title, html, details }) => {
    const roleKey = title.toLowerCase().replace(/\s+/g, " ");
    const occurrence = (counts.get(roleKey) ?? 0) + 1;
    counts.set(roleKey, occurrence);

    const description = [html, ...context, ...shared, ...details].filter(Boolean);
    const ownLinks = [html, ...details].flatMap(applicationLinks);
    const waysToApply = [...new Set([...ownLinks, ...sharedLinks])];
    if (!waysToApply.length) return [];
    const listingEvidence = roles.length === 1 ? description : [html, ...details];
    const listingUrls = [...new Set(listingEvidence.flatMap((line) => roleListingLinks(line, title)))];
    return [{
      source_posting_id: `${commentId}:${roleKey}:${occurrence}`,
      source_url: `https://news.ycombinator.com/item?id=${commentId}`,
      source_updated_at: null,
      title,
      location,
      description_html: sanitizeHtml(description.map((line) => `<p>${line}</p>`).join("") +
        waysToApply.filter((url) => !description.some((line) => links(line).some((link) => link.url.href === url))).map((url) => {
          const escaped = url.replaceAll("&", "&amp;").replaceAll('"', "&quot;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
          return `<p><a href="${escaped}">${escaped}</a></p>`;
        }).join(""), {
        allowedTags: ["p", "a", "b", "strong", "i", "em", "code"],
        allowedAttributes: { a: ["href"] },
        allowedSchemes: ["http", "https", "mailto"],
        allowProtocolRelative: false,
      }),
      company_name: company,
      company_website: companyWebsite,
      employer_listing_urls: listingUrls,
    }];
  });
}
