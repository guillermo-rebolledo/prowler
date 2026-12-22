"use server";

import { refresh } from "next/cache";
import { z } from "zod";
import { approveProfile, editProfileFact, importProfileFacts, removeProfileFact } from "../../lib/db";
import { fetchRepositories, githubLogin } from "../../lib/github";
import { githubFacts, linkedinFacts, resumeFacts, type ProfileFactInput } from "../../lib/profile";

const maxUploadBytes = 512 * 1024;

type Upload = { failure: string } | { name: string; text: string };

/** Read an upload into memory. The file itself is never stored, so nothing outlives the import. */
async function readUpload(entry: FormDataEntryValue | null): Promise<Upload> {
  if (!(entry instanceof File) || entry.size === 0) return { failure: "Choose a file to import." };
  if (entry.size > maxUploadBytes) return { failure: "That file is larger than 512 KB." };

  const name = entry.name.trim() || "upload";
  const text = await entry.text();
  if (text.includes("\u0000") || text.startsWith("%PDF")) {
    return { failure: `${name} is not plain text. Export it as text, Markdown, or CSV first.` };
  }

  return { name, text };
}

function confirmImport(count: number, name: string) {
  refresh();
  if (count === 0) return `No new facts found in ${name}.`;
  return `Imported ${count} draft ${count === 1 ? "fact" : "facts"} from ${name}. The file was not kept.`;
}

export async function importResume(_previous: string | null, form: FormData) {
  const upload = await readUpload(form.get("resume"));
  if ("failure" in upload) return upload.failure;

  return confirmImport(await importProfileFacts(resumeFacts(upload.name, upload.text)), upload.name);
}

export async function importLinkedin(_previous: string | null, form: FormData) {
  const entries = form.getAll("export");
  if (entries.length === 0) return "Choose the CSV files from your LinkedIn export.";

  const facts: ProfileFactInput[] = [];
  const names: string[] = [];
  for (const entry of entries) {
    const upload = await readUpload(entry);
    if ("failure" in upload) return upload.failure;

    facts.push(...linkedinFacts(upload.name, upload.text));
    names.push(upload.name);
  }

  return confirmImport(await importProfileFacts(facts), names.join(", "));
}

export async function addRepositories(_previous: string | null, form: FormData) {
  const owner = githubLogin(form.get("login"));
  const selected = new Set(form.getAll("repository").filter((name) => typeof name === "string"));
  if (!owner) return "That GitHub username is not valid.";
  if (selected.size === 0) return "Select at least one repository.";

  // Re-read the repositories so stored facts come from GitHub, not from the submitted form.
  const outcome = await fetchRepositories(owner);
  if ("failure" in outcome) return outcome.failure;

  const facts = githubFacts(outcome.repositories.filter((repository) => selected.has(repository.name)));
  return confirmImport(await importProfileFacts(facts), `github.com/${owner}`);
}

const factId = z.uuid();
const factText = z.string().trim().min(1).max(300);

export async function saveFact(id: string, form: FormData) {
  const fact = factText.safeParse(form.get("fact"));
  if (!factId.safeParse(id).success) return;

  if (fact.success) await editProfileFact(id, fact.data);
  // Always re-render: a rejected edit must show the stored fact again, not the typed text.
  refresh();
}

export async function removeFact(id: string) {
  if (!factId.safeParse(id).success) return;

  await removeProfileFact(id);
  refresh();
}

export async function approve() {
  await approveProfile();
  refresh();
}
