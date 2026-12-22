import { expect, test } from "@playwright/test";

const resume = `Guillermo Prowler
hire@example.com · +52 55 1234 5678

EXPERIENCE

Staff Product Engineer — Fixture Studio (2021–2026)
Built accessible design tooling used by 40 designers.
Shipped https://example.com/tokens to 1M users.

SKILLS

TypeScript, PostgreSQL, Next.js
AWS, GCP, SQL
`;

const positions = `Company Name,Title,Description,Location,Started On,Finished On
Fixture Studio,Staff Product Engineer,"Led the design systems team, shipping an accessible component library.",Mexico City,Mar 2021,
Orbit Labs,Senior Engineer,Built data pipelines for analytics.,Remote,Jan 2018,Feb 2021
`;

const skills = `Name
GraphQL
Kubernetes
`;

test("the job seeker imports, edits, and approves a Candidate Profile", async ({ page }) => {
  test.setTimeout(60_000);

  await page.goto("/profile");
  await expect(page.getByText("No profile facts yet.")).toBeVisible();

  await page.getByLabel("Résumé").setInputFiles({
    name: "resume.txt",
    mimeType: "text/plain",
    buffer: Buffer.from(resume),
  });
  await page.getByRole("button", { name: "Import résumé" }).click();
  await expect(page.getByText("The file was not kept.")).toBeVisible();

  const draft = page.getByRole("region", { name: "Draft facts" });
  const fact = (name: string) => draft.getByRole("textbox", { name, exact: true });
  await expect(fact("Staff Product Engineer — Fixture Studio (2021–2026)")).toBeVisible();
  await expect(fact("Built accessible design tooling used by 40 designers.")).toBeVisible();
  await expect(fact("TypeScript, PostgreSQL, Next.js")).toBeVisible();
  // A line that mentions a link, or names only upper-case tools, is still a fact.
  await expect(fact("Shipped https://example.com/tokens to 1M users.")).toBeVisible();
  await expect(fact("AWS, GCP, SQL")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /hire@example\.com/ })).toHaveCount(0);
  await expect(fact("EXPERIENCE")).toBeVisible();

  await page.getByLabel("LinkedIn export").setInputFiles([
    { name: "Positions.csv", mimeType: "text/csv", buffer: Buffer.from(positions) },
    { name: "Skills.csv", mimeType: "text/csv", buffer: Buffer.from(skills) },
  ]);
  await page.getByRole("button", { name: "Import LinkedIn export" }).click();
  await expect(fact("Senior Engineer at Orbit Labs · Jan 2018–Feb 2021")).toBeVisible();
  await expect(fact("GraphQL")).toBeVisible();

  const factItem = (name: string) => page.getByRole("listitem")
    .filter({ has: page.getByRole("textbox", { name, exact: true }) });
  const current = factItem("Staff Product Engineer at Fixture Studio · Mar 2021–present");
  await current.getByText("LinkedIn export · evidence").click();
  await expect(current.getByText("Led the design systems team, shipping an accessible component library."))
    .toBeVisible();
  await expect(current.getByText("Positions.csv")).toBeVisible();

  await page.getByLabel("GitHub username").fill("fixture-user");
  await page.getByRole("button", { name: "Find repositories" }).click();
  await page.getByRole("checkbox", { name: "prowler · TypeScript" }).check();
  await expect(page.getByRole("checkbox", { name: "borrowed · Go" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add selected repositories" }).click();

  const repository = factItem("GitHub repository prowler · TypeScript");
  await expect(repository).toBeVisible();
  await repository.getByText("GitHub · evidence").click();
  await expect(repository.getByText("Private job scouting for one job seeker.")).toBeVisible();
  await expect(repository.getByText("https://github.com/fixture-user/prowler")).toBeVisible();
  await expect(fact("GitHub repository design-tokens · CSS")).toHaveCount(0);

  await factItem("EXPERIENCE").getByRole("button", { name: "Remove fact" }).click();
  await expect(fact("EXPERIENCE")).toHaveCount(0);

  const skillsFact = factItem("TypeScript, PostgreSQL, Next.js");
  await skillsFact.getByRole("textbox").fill("TypeScript, PostgreSQL, Next.js, Playwright");
  await skillsFact.getByRole("button", { name: "Save fact" }).click();
  const edited = factItem("TypeScript, PostgreSQL, Next.js, Playwright");
  await expect(edited).toBeVisible();
  await edited.getByText("Résumé · evidence").click();
  await expect(edited.getByText("TypeScript, PostgreSQL, Next.js", { exact: true })).toBeVisible();

  await expect(page.getByText("No facts are approved, so matching stays paused.")).toBeVisible();
  await page.getByRole("button", { name: "Approve profile" }).click();
  await expect(page.getByText(/approved facts are eligible for matching/)).toBeVisible();
  await expect(draft).toHaveCount(0);

  const approved = page.getByRole("region", { name: "Approved facts" });
  await expect(approved.getByRole("textbox", { name: "GitHub repository prowler · TypeScript" })).toBeVisible();

  await page.reload();
  await expect(approved.getByRole("textbox", { name: "Senior Engineer at Orbit Labs · Jan 2018–Feb 2021" }))
    .toBeVisible();
  expect(await page.content()).not.toContain("hire@example.com");

  const approvedSkills = factItem("TypeScript, PostgreSQL, Next.js, Playwright");
  await approvedSkills.getByRole("textbox").fill("TypeScript, PostgreSQL, Next.js, Playwright, SQL");
  await approvedSkills.getByRole("button", { name: "Save fact" }).click();
  await expect(draft.getByRole("textbox", { name: "TypeScript, PostgreSQL, Next.js, Playwright, SQL" }))
    .toBeVisible();
  await expect(page.getByText(/draft fact is not eligible for matching/)).toBeVisible();
});
