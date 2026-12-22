"use server";

import { refresh } from "next/cache";
import { extractTextItems, getDocumentProxy } from "unpdf";
import { z } from "zod";
import { approveProfile, importProfileFacts, removeProfileFacts, saveProfileFacts } from "../../lib/db";
import { requestReassessment } from "../../lib/reassessment";
import { fetchRepositories, githubLogin } from "../../lib/github";
import { pdfResumeText } from "../../lib/pdf-resume";
import {
  githubFacts, linkedinFacts, profileUploadLimit, profileUploadLimitError, resumeFacts, type ProfileFactInput,
} from "../../lib/profile";

type Upload = { failure: string } | { name: string; text: string };

function checkUpload(entry: FormDataEntryValue | null): { failure: string } | { name: string; file: File } {
  if (!(entry instanceof File) || entry.size === 0) return { failure: "Choose a non-empty file to import." };
  if (entry.size > profileUploadLimit) return { failure: profileUploadLimitError };
  return { name: entry.name.trim() || "upload", file: entry };
}

async function readPdf(name: string, data: Uint8Array): Promise<Upload> {
  try {
    const document = await getDocumentProxy(data, { stopAtErrors: true, verbosity: 0 });
    try {
      const { items } = await extractTextItems(document);
      if (items.some((page) => page.some((item) => item.str.replaceAll("\u0000", "").trim()))) {
        return { name, text: pdfResumeText(items) };
      }
      return { failure: "This PDF has no selectable text. Upload a plain text or Markdown résumé instead." };
    } finally {
      await document.loadingTask.destroy();
    }
  } catch (error) {
    if (error instanceof Error && error.name === "PasswordException") {
      return { failure: "This PDF is password-protected. Upload a copy without a password, or use plain text or Markdown." };
    }
    return { failure: "Prowler could not read this PDF. Export a new copy or upload plain text or Markdown." };
  }
}

/** Read the file in memory so only extracted facts and excerpts can outlive the request. */
async function readResume(name: string, file: File): Promise<Upload> {
  const data = new Uint8Array(await file.arrayBuffer());
  const header = new TextDecoder().decode(data.subarray(0, 1024));
  if (/(?:^|[\r\n])%PDF-\d\.\d/.test(header) || /\.pdf$/i.test(name) || file.type === "application/pdf") {
    return readPdf(name, data);
  }

  if (/\.(?:txt|md|markdown)$/i.test(name) || ["text/plain", "text/markdown"].includes(file.type)) {
    const text = new TextDecoder().decode(data);
    if (!text.includes("\u0000")) return { name, text };
  }

  return { failure: "Upload a PDF with selectable text, or export your résumé as plain text or Markdown." };
}

function confirmImport(count: number, name: string) {
  refresh();
  if (count === 0) return `No new facts found in ${name}.`;
  return `Imported ${count} draft ${count === 1 ? "fact" : "facts"} from ${name}. The file was not kept.`;
}

export async function importResume(_previous: string | null, form: FormData) {
  const upload = checkUpload(form.get("resume"));
  if ("failure" in upload) return upload.failure;

  const resume = await readResume(upload.name, upload.file);
  if ("failure" in resume) return resume.failure;
  return confirmImport(await importProfileFacts(resumeFacts(resume.name, resume.text)), resume.name);
}

export async function importLinkedin(_previous: string | null, form: FormData) {
  const entries = form.getAll("export");
  if (entries.length === 0) return "Choose the CSV files from your LinkedIn export.";

  const facts: ProfileFactInput[] = [];
  const names: string[] = [];
  for (const entry of entries) {
    const upload = checkUpload(entry);
    if ("failure" in upload) return upload.failure;

    const text = await upload.file.text();
    if (text.includes("\u0000") || text.startsWith("%PDF")) {
      return `${upload.name} is not plain text. Export it as text, Markdown, or CSV first.`;
    }

    facts.push(...linkedinFacts(upload.name, text));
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
const factTextError = "Each fact needs 1 to 300 characters. Review your edits and try again.";

export async function saveFact(id: string, _previous: string | null, form: FormData) {
  const fact = factText.safeParse(form.get("fact"));
  if (!factId.safeParse(id).success) return null;

  if (fact.success && await saveProfileFacts([{ id, fact: fact.data }])) await requestReassessment();
  // Always re-render: a rejected edit must show the stored fact again, not the typed text.
  refresh();
  return fact.success ? null : factTextError;
}

export async function removeFact(id: string) {
  if (!factId.safeParse(id).success) return;

  if (await removeProfileFacts([id])) await requestReassessment();
  refresh();
}

export async function saveAllFacts(form: FormData, draftIds: string[]) {
  const edits = z.record(factId, factText).safeParse(Object.fromEntries(form));
  const drafts = z.array(factId).safeParse(draftIds);
  if (!edits.success || !drafts.success) {
    return factTextError;
  }

  const ids = new Set([...drafts.data, ...Object.keys(edits.data)]);
  const facts = [...ids].map((id) => ({ id, fact: edits.data[id] }));
  if (facts.length === 0) return "No changes to save.";
  const saved = await saveProfileFacts(facts);
  if (saved) await requestReassessment();
  refresh();
  if (saved === 0) return "No changes to save.";
  return `Saved ${saved} ${saved === 1 ? "fact" : "facts"}.`;
}

export async function removeAllFacts(ids: string[]) {
  const selected = z.array(factId).safeParse(ids);
  if (!selected.success || selected.data.length === 0) return;

  if (await removeProfileFacts(selected.data)) await requestReassessment();
  refresh();
}

export async function approve() {
  const approved = await approveProfile();
  if (approved) await requestReassessment();
  refresh();
  return { approved };
}
