import { z } from "zod";

export const criterionLabels = {
  role: "Role",
  seniority: "Seniority",
  compensation: "Compensation",
  location: "Location",
  arrangement: "Work arrangement",
} as const;

export type Criterion = keyof typeof criterionLabels;
export const criteria = Object.keys(criterionLabels) as Criterion[];

export const seniorityLabels = {
  intern: "Intern",
  junior: "Junior",
  mid: "Mid-level",
  senior: "Senior",
  staff: "Staff",
  principal: "Principal",
} as const;
export type Seniority = keyof typeof seniorityLabels;

export const arrangementLabels = { remote: "Remote", hybrid: "Hybrid", onsite: "On-site" } as const;
export type Arrangement = keyof typeof arrangementLabels;

export const currencies = ["USD", "MXN", "CAD", "EUR", "GBP"] as const;

const regionNames = new Intl.DisplayNames("en", { type: "region", fallback: "none" });
const letters = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];

/** ISO country codes with English names. Skips retired codes and codes that are not countries. */
export const countries = letters
  .flatMap((first) => letters.map((second) => first + second))
  .filter((code) => !["EU", "EZ", "UN", "QO", "XA", "XB", "ZZ"].includes(code)
    && new Intl.Locale(`und-${code}`).region === code)
  .flatMap((code) => {
    const name = regionNames.of(code);
    return name ? [{ code, name }] : [];
  })
  .sort((a, b) => a.name.localeCompare(b.name, "en"));

const levelWords = new Set([
  "intern", "internship", "junior", "jr", "entry", "mid", "intermediate", "level", "senior", "sr", "staff", "principal", "lead",
]);
const fillerWords = new Set(["of", "the", "and", "for", "in", "to", "a", "an", "at", "or"]);

/** The words that name a role. Seniority is its own criterion, so level words are left out. */
export function roleWords(title: string) {
  return (title.toLowerCase()
    .replace(/member of (?:the )?technical staff/g, "engineer")
    .replace(/front[\s-]end/g, "frontend")
    .replace(/back[\s-]end/g, "backend")
    .replace(/full[\s-]stack/g, "fullstack")
    .match(/[\p{L}\d+#]+/gu) ?? [])
    .map((word) => /^(?:developer|programmer|swe)$/.test(word) ? "engineer" : word)
    .filter((word) => !levelWords.has(word) && !fillerWords.has(word));
}

const importance = z.enum(["required", "preferred"]);
export type Importance = z.infer<typeof importance>;

function criterion<T extends z.ZodType>(value: T) {
  return z.object({ importance, value }).optional();
}

/** A criterion the job seeker leaves blank is absent, so it never affects an Opportunity. */
export const searchPreferences = z.object({
  role: criterion(z.array(z.string().trim().max(80, "Use up to 80 characters per role.")
    .refine((role) => roleWords(role).length > 0, "Name each role, such as Product Engineer."))
    .min(1).max(10, "Use up to 10 roles.")),
  seniority: criterion(z.array(z.enum(Object.keys(seniorityLabels) as Seniority[])).min(1)),
  compensation: criterion(z.object({
    minimum: z.number("Enter a whole number.").int("Enter a whole number.")
      .positive("Enter an amount above zero.").max(1_000_000_000, "Enter a smaller amount."),
    currency: z.enum(currencies),
  })),
  location: criterion(z.string().refine((code) => countries.some((country) => country.code === code), "Choose a country.")),
  arrangement: criterion(z.array(z.enum(Object.keys(arrangementLabels) as Arrangement[])).min(1)),
});

export type SearchPreferences = z.infer<typeof searchPreferences>;
