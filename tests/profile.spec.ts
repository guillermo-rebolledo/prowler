import { expect, test, type Locator, type Page } from "@playwright/test";

function factItem(page: Page, name: string, scope: Page | Locator = page) {
  return scope.getByRole("listitem").filter({ has: page.getByRole("textbox", { name, exact: true }) });
}

const resume = `Guillermo Prowler
hire@example.com · +52 55 1234 5678
linkedin.com/in/fixture-user | fixture.dev

EXPERIENCE

Staff Product Engineer — Fixture Studio (2021–2026)
Built accessible design tooling used by 40 designers.
Shipped https://example.com/tokens to 1M users.

SKILLS

TypeScript, PostgreSQL, Next.js
AWS, GCP, SQL
Node.js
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

  const resumeInput = page.getByLabel("Résumé");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Opportunities" })).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Settings" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Theme" })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("link", { name: "Import your background" })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Tab");
  await expect(resumeInput).toBeFocused();
  await expect(resumeInput).toHaveAccessibleDescription(/Up to 512 KB/);
  await resumeInput.setInputFiles({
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
  await expect(fact("Node.js")).toBeVisible();
  await expect(page.getByRole("textbox", { name: /hire@example\.com/ })).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: /linkedin\.com\/in\/fixture-user/ })).toHaveCount(0);
  await expect(fact("EXPERIENCE")).toBeVisible();

  await page.getByLabel("LinkedIn export").setInputFiles([
    { name: "Positions.csv", mimeType: "text/csv", buffer: Buffer.from(positions) },
    { name: "Skills.csv", mimeType: "text/csv", buffer: Buffer.from(skills) },
  ]);
  await page.getByRole("button", { name: "Import LinkedIn export" }).click();
  await expect(fact("Senior Engineer at Orbit Labs · Jan 2018–Feb 2021")).toBeVisible();
  await expect(fact("GraphQL")).toBeVisible();

  const current = factItem(page, "Staff Product Engineer at Fixture Studio · Mar 2021–present");
  const evidence = current.getByText("LinkedIn export · evidence");
  const contentTransition = () => evidence.evaluate(summary =>
    getComputedStyle(summary.parentElement!, "::details-content").transitionProperty);
  await evidence.click();
  await expect.poll(contentTransition).toContain("height");
  expect(await contentTransition()).toContain("opacity");
  await expect(current.getByText("Led the design systems team, shipping an accessible component library."))
    .toBeVisible();
  await expect(current.getByText("Positions.csv")).toBeVisible();
  await evidence.press("Enter");
  await expect(current.getByText("Positions.csv")).toBeHidden();
  await evidence.press("Space");
  await expect(current.getByText("Positions.csv")).toBeVisible();
  expect(await contentTransition()).toBe("none");
  expect(await current.evaluate(row => row.getAnimations({ subtree: true }).length)).toBe(0);

  const username = page.getByLabel("GitHub username");
  await username.fill("invalid username");
  await page.getByRole("button", { name: "Find repositories" }).click();
  await expect(username).toHaveAccessibleDescription(/GitHub username is not valid/);
  await username.fill("fixture-user");
  await page.getByRole("button", { name: "Find repositories" }).click();
  await page.getByRole("checkbox", { name: "prowler · TypeScript" }).check();
  await expect(page.getByRole("checkbox", { name: "borrowed · Go" })).toHaveCount(0);
  await page.getByRole("button", { name: "Add selected repositories" }).click();

  const repository = factItem(page, "GitHub repository prowler · TypeScript");
  await expect(repository).toBeVisible();
  await repository.getByText("GitHub · evidence").click();
  await expect(repository.getByText("Private job scouting for one job seeker.")).toBeVisible();
  await expect(repository.getByText("https://github.com/fixture-user/prowler")).toBeVisible();
  await expect(fact("GitHub repository design-tokens · CSS")).toHaveCount(0);

  await factItem(page, "EXPERIENCE").getByRole("button", { name: "Remove fact" }).click();
  await expect(fact("EXPERIENCE")).toHaveCount(0);

  const skillsFact = factItem(page, "TypeScript, PostgreSQL, Next.js");
  await skillsFact.getByRole("textbox").fill("   ");
  await skillsFact.getByRole("button", { name: "Save fact" }).click();
  await expect(skillsFact.getByRole("textbox")).toHaveAccessibleDescription(/Each fact needs 1 to 300 characters/);
  await expect(skillsFact.getByRole("textbox")).toHaveValue("TypeScript, PostgreSQL, Next.js");
  await skillsFact.getByRole("textbox").fill("TypeScript, PostgreSQL, Next.js, Playwright");
  await skillsFact.getByRole("button", { name: "Save fact" }).click();
  const saved = page.getByRole("region", { name: "Saved facts" });
  const edited = factItem(page, "TypeScript, PostgreSQL, Next.js, Playwright", saved);
  await expect(edited).toBeVisible();
  await expect(fact("TypeScript, PostgreSQL, Next.js, Playwright")).toHaveCount(0);
  await edited.getByText("Résumé · evidence").click();
  await expect(edited.getByText("TypeScript, PostgreSQL, Next.js", { exact: true })).toBeVisible();

  await expect(page.getByText("No facts are approved, so matching stays paused.")).toBeVisible();
  await page.getByRole("button", { name: "Approve profile" }).click();
  await expect(page.getByText(/approved facts are eligible for matching/)).toBeVisible();
  await expect(draft).toHaveCount(0);
  await expect(saved).toHaveCount(0);

  const approved = page.getByRole("region", { name: "Approved facts" });
  await expect(approved.getByRole("textbox", { name: "GitHub repository prowler · TypeScript" })).toBeVisible();

  await page.reload();
  await expect(approved.getByRole("textbox", { name: "Senior Engineer at Orbit Labs · Jan 2018–Feb 2021" }))
    .toBeVisible();
  expect(await page.content()).not.toContain("hire@example.com");

  const approvedSkills = factItem(page, "TypeScript, PostgreSQL, Next.js, Playwright");
  await approvedSkills.getByRole("textbox").fill("TypeScript, PostgreSQL, Next.js, Playwright, SQL");
  await approvedSkills.getByRole("button", { name: "Save fact" }).click();
  await expect(saved.getByRole("textbox", { name: "TypeScript, PostgreSQL, Next.js, Playwright, SQL" }))
    .toBeVisible();
  await expect(page.getByText(/saved fact awaits approval/)).toBeVisible();
});

test("the job seeker reviews a multi-page PDF résumé and keeps their profile after rejected uploads", async ({ page }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto("/profile");
  const input = page.getByLabel("Résumé");
  const submit = page.getByRole("button", { name: "Import résumé" });
  await input.setInputFiles("tests/fixtures/resume.pdf");
  await submit.click();
  await expect(page.getByText("Imported 5 draft facts from resume.pdf. The file was not kept.")).toBeVisible();

  const drafts = page.getByRole("region", { name: "Draft facts" });
  await expect(drafts.getByRole("textbox", { name: "Platform Engineer at Paper Trail" })).toBeVisible();
  await expect(drafts.getByRole("textbox", {
    name: "Reduced deployment time by 40 percent by automating release checks.",
    exact: true,
  })).toBeVisible();
  await expect(drafts.getByRole("textbox", { name: "by automating release checks.", exact: true })).toHaveCount(0);
  await expect(drafts.getByRole("textbox", { name: "EXPERIENCE", exact: true })).toHaveCount(0);
  await expect(drafts.getByRole("textbox", { name: "Strengths", exact: true })).toHaveCount(0);
  await expect(drafts.getByRole("textbox", { name: "Selected Impact", exact: true })).toHaveCount(0);
  await expect(drafts.getByRole("textbox", { name: "Figma", exact: true })).toBeVisible();
  await expect(drafts.getByRole("textbox", { name: "Strengths: Accessibility testing", exact: true })).toBeVisible();
  const secondPage = "Maintained Go and PostgreSQL services.";
  const item = factItem(page, secondPage, drafts);
  await item.getByRole("textbox").fill("Maintained PostgreSQL services.");
  await item.getByRole("button", { name: "Save fact" }).click();
  const saved = page.getByRole("region", { name: "Saved facts" });
  const approved = page.getByRole("region", { name: "Approved facts" });
  await expect(saved.getByRole("textbox", { name: "Maintained PostgreSQL services." })).toBeVisible();
  await expect(drafts.getByRole("textbox")).toHaveCount(4);

  const saveAll = page.getByRole("button", { name: "Save all facts" });
  await saveAll.click();
  await expect(page.getByRole("status").filter({ hasText: "Saved 4 facts." })).toBeVisible();
  await page.reload();
  await expect(drafts).toHaveCount(0);
  await expect(saved.getByRole("textbox", { name: "Figma", exact: true })).toBeVisible();
  await expect(approved.getByRole("textbox", { name: "Figma", exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Approve profile" }).click();
  await expect(saved).toHaveCount(0);
  await page.reload();

  await expect(approved.getByRole("textbox", { name: "Figma", exact: true })).toBeVisible();
  const edited = factItem(page, "Maintained PostgreSQL services.", approved);
  await edited.getByText("Résumé · evidence").click();
  await expect(edited.getByText(secondPage)).toBeVisible();
  await expect(edited.getByText("resume.pdf")).toBeVisible();
  await expect(page.getByText("PDF metadata outside the Candidate Profile")).toHaveCount(0);
  await expect(page.getByRole("link", { name: "resume.pdf" })).toHaveCount(0);
  const approvedCount = await approved.getByRole("textbox").count();

  for (const [file, message] of [
    ["tests/fixtures/scanned-resume.pdf", /no selectable text.*plain text or Markdown/i],
    ["tests/fixtures/locked-resume.pdf", /password.protected.*without a password/i],
    [{ name: "invalid.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\ninvalid") }, /could not read this PDF.*export/i],
    [{ name: "resume.rtf", mimeType: "application/rtf", buffer: Buffer.from("{\\rtf1 Resume}") }, /export your résumé as plain text or Markdown/i],
    [{ name: "oversized.pdf", mimeType: "application/pdf", buffer: Buffer.alloc(2 * 1024 * 1024) }, /512 KB.*smaller/i],
  ] as const) {
    await input.setInputFiles(file);
    await submit.click();
    await expect(page.getByRole("status").filter({ hasText: message })).toBeVisible();
    await expect(input).toHaveAccessibleDescription(message);
    await expect(drafts).toHaveCount(0);
    await expect(approved.getByRole("textbox")).toHaveCount(approvedCount);
    await expect(edited.getByRole("textbox")).toHaveValue("Maintained PostgreSQL services.");
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);

  await edited.getByRole("textbox").fill("Maintained production PostgreSQL services.");
  await approved.getByRole("textbox", { name: "Platform Engineer at Paper Trail", exact: true })
    .fill("Platform Engineer at Paper Trail Studio");
  await saveAll.click();
  await expect(page.getByRole("status").filter({ hasText: "Saved 2 facts." })).toBeVisible();
  await page.reload();
  await expect(drafts).toHaveCount(0);
  await expect(saved.getByRole("textbox")).toHaveCount(2);
  await expect(saved.getByRole("textbox", { name: "Maintained production PostgreSQL services." })).toBeVisible();
  await expect(saved.getByRole("textbox", { name: "Platform Engineer at Paper Trail Studio" })).toBeVisible();
  await expect(approved.getByRole("textbox")).toHaveCount(approvedCount - 2);

  const removeAll = page.getByRole("button", { name: "Remove all facts" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await removeAll.click();
  await expect(saved.getByRole("textbox")).toHaveCount(2);
  page.once("dialog", (dialog) => dialog.accept());
  await removeAll.click();
  await expect(page.getByText("No profile facts yet.")).toBeVisible();
  await page.reload();
  await expect(page.getByText("No profile facts yet.")).toBeVisible();
});
