"use server";

import { refresh } from "next/cache";
import { savePreferences } from "../../lib/db";
import { requestReassessment } from "../../lib/reassessment";
import { criteria, criterionLabels, searchPreferences, type Criterion } from "../../lib/preferences";

export async function saveSettings(form: FormData) {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const minimum = text("compensation");
  const roles = text("role").split(/[,\n]/).map((role) => role.trim()).filter(Boolean);
  const values: Record<Criterion, unknown> = {
    role: roles.length > 0 ? roles : undefined,
    seniority: form.has("seniority") ? form.getAll("seniority") : undefined,
    compensation: minimum ? { minimum: Number(minimum), currency: text("currency") } : undefined,
    location: text("location") || undefined,
    arrangement: form.has("arrangement") ? form.getAll("arrangement") : undefined,
  };

  const parsed = searchPreferences.safeParse(Object.fromEntries(criteria
    .filter((criterion) => values[criterion] !== undefined)
    .map((criterion) => [criterion, { importance: text(`${criterion}-importance`), value: values[criterion] }])));
  if (!parsed.success) {
    const [issue] = parsed.error.issues;
    const criterion = criteria.find((name) => name === issue.path[0]);
    return { saved: false, message: `${criterion ? `${criterionLabels[criterion]}: ` : ""}${issue.message}` };
  }

  if (await savePreferences(parsed.data)) await requestReassessment();
  refresh();
  return { saved: true, message: "Preferences saved." };
}
