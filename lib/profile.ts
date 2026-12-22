import { repositoryLabel, type GithubRepository } from "./github";

export const profileUploadLimitKilobytes = 512;
export const profileUploadLimit = profileUploadLimitKilobytes * 1024;
export const profileUploadLimitError = `This file exceeds ${profileUploadLimitKilobytes} KB. Choose a smaller file.`;

export type ProfileSource = "resume" | "linkedin" | "github";

export type ProfileFactInput = {
  source: ProfileSource;
  source_reference: string;
  excerpt: string;
  fact: string;
};

const maxFacts = 200;
const maxExcerpt = 600;
const maxFact = 300;
const bullet = /^[-*•·]\s+/;
const markdownHeading = /^#{1,6}\s/;
const contact = /^(?:[\w.+-]+@[\w-]+\.\w+|[+(]?\d[\d ()+.-]{6,})$/i;
const webLink = /^(?:https?:\/\/|www\.)\S+$/i;
const bareWebLink = /^(?:[a-z\d](?:[a-z\d-]*[a-z\d])?\.)+[a-z]{2,}(?:[/?#]\S*)?$/i;

/**
 * A line carrying nothing but contact details, so the profile never starts with an address
 * or a phone number. A line that merely mentions a link keeps its wording: skipping it
 * silently would hide a fact the job seeker never got to inspect.
 */
function contactDetails(line: string) {
  const parts = line.split(/\s*[·|•]\s*|\s{2,}/).map((part) => part.trim()).filter(Boolean);
  // A URL with a path or scheme makes other bare domains in the same row recognizable
  // as links. A technology name such as Node.js on its own stays eligible as a fact.
  const linkedRow = parts.some((part) => webLink.test(part) || (bareWebLink.test(part) && part.includes("/")));
  return parts.every((part) => contact.test(part) || (linkedRow && bareWebLink.test(part)) || webLink.test(part));
}

function fact(source: ProfileSource, reference: string, excerpt: string, text: string): ProfileFactInput {
  return {
    source,
    source_reference: reference.slice(0, 200),
    excerpt: excerpt.trim().slice(0, maxExcerpt),
    fact: text.trim().slice(0, maxFact),
  };
}

/** Minimal RFC 4180 reader: LinkedIn quotes any cell holding a comma or a line break. */
function readCsv(text: string) {
  const rows: string[][] = [[""]];
  let quoted = false;

  for (let index = 0; index < text.length; index++) {
    const character = text[index];
    const row = rows[rows.length - 1];
    if (quoted) {
      if (character === '"' && text[index + 1] === '"') index++;
      else if (character === '"') { quoted = false; continue; }
      row[row.length - 1] += text[index];
    } else if (character === '"') quoted = true;
    else if (character === ",") row.push("");
    else if (character === "\n") rows.push([""]);
    else if (character !== "\r") row[row.length - 1] += character;
  }

  return rows.filter((row) => row.some((cell) => cell.trim() !== ""));
}

/**
 * Facts from the CSV files of a LinkedIn data export, recognised by their columns:
 * positions carry the role history, skills carry one skill per row.
 */
export function linkedinFacts(fileName: string, text: string) {
  const [header = [], ...rows] = readCsv(text);
  const columns = header.map((cell) => cell.trim().toLowerCase());
  const column = (name: string) => columns.indexOf(name);
  const [title, company, description, started, finished] =
    ["title", "company name", "description", "started on", "finished on"].map(column);

  if (title >= 0 && company >= 0) {
    return rows
      .filter((row) => row[title]?.trim() && row[company]?.trim())
      .map((row) => {
        const dates = row[started]?.trim()
          ? ` · ${row[started].trim()}–${row[finished]?.trim() || "present"}`
          : "";
        const role = `${row[title].trim()} at ${row[company].trim()}${dates}`;
        return fact("linkedin", fileName, row[description]?.trim() || role, role);
      })
      .slice(0, maxFacts);
  }

  if (columns.length === 1 && columns[0] === "name") {
    return rows
      .filter((row) => row[0]?.trim())
      .map((row) => fact("linkedin", fileName, row[0].trim(), row[0].trim()))
      .slice(0, maxFacts);
  }

  return [];
}

/** One fact per résumé line, keeping the line itself as the supporting excerpt. */
export function resumeFacts(fileName: string, text: string) {
  const facts = text
    .split(/\r?\n/)
    .map((line) => line.replace(bullet, "").trim())
    .filter((line) => line.length >= 3 && !markdownHeading.test(line) && !contactDetails(line))
    .map((line) => fact("resume", fileName, line, line));

  return facts.slice(0, maxFacts);
}

/** One fact per repository the job seeker selected, with the repository page as its reference. */
export function githubFacts(repositories: GithubRepository[]) {
  return repositories
    .map((repository) => fact(
      "github",
      repository.html_url,
      repository.description?.trim()
        || `${repository.name} is a public ${repository.language ?? "unknown-language"} repository with no description.`,
      `GitHub repository ${repositoryLabel(repository)}`,
    ))
    .slice(0, maxFacts);
}
