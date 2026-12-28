import { expect, test, type Page } from "@playwright/test";
import { Client } from "pg";

const scoutButton = (page: Page) => page.getByRole("button", { name: "Scout now" });
const sourceResultsSummary = (page: Page) => page.locator("summary").filter({ hasText: "Recent source results" });

async function openSourceResults(page: Page) {
  const summary = sourceResultsSummary(page);
  await summary.waitFor();
  if ((await summary.locator("..").getAttribute("open")) === null) await summary.click();
}

async function expireCooldown(page: Page) {
  await expect(page.getByText("Scouting is in progress.")).toBeHidden({ timeout: 30_000 });
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  try {
    await db.query(`UPDATE scouting_executions SET requested_at = now() - interval '30 minutes'
      WHERE finished_at IS NOT NULL AND schedule_execution_id IS NULL`);
  } finally {
    await db.end();
  }
  await page.reload();
  await expect(scoutButton(page)).toBeEnabled();
}

test("review decisions follow an Opportunity through a Greenhouse refresh", async ({ page, context, request }) => {
  test.setTimeout(60_000);
  const drawer = page.getByRole("dialog");
  const reviewStatus = drawer.getByRole("status");
  const scoutButton = page.getByRole("button", { name: "Scout now" });
  const scout = async () => {
    await expireCooldown(page);
    await scoutButton.click();
    await openSourceResults(page);
  };
  const greenhouseRuns = page.getByRole("region", { name: "Recent source results" }).getByRole("listitem").filter({ hasText: "Greenhouse" });
  const openOpportunity = (name: string) => page.getByRole("link", { name, exact: true }).click();
  const closeDrawer = async () => {
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(page).not.toHaveURL(/[?&]opportunity=/);
  };
  const showView = async (name: string) => {
    await expect(page.getByText("Scouting is in progress.")).toBeHidden({ timeout: 20_000 });
    const link = page.getByRole("navigation", { name: "Opportunity views" }).getByRole("link", { name, exact: true });
    await link.click();
    await expect(link).toHaveAttribute("aria-current", "page");
  };

  await page.goto("/?view=pending");
  await expect(page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Opportunities" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByText("No opportunities awaiting assessment.")).toBeVisible();
  await expect(page.getByText("No scouting runs yet.")).toBeVisible();
  await scout();
  await expect(greenhouseRuns.getByText("Succeeded · 3 postings")).toBeVisible({ timeout: 20_000 });
  await expect(scoutButton).toBeDisabled();
  await expect(page.getByText("Scout now available at")).toBeVisible();

  await page.reload();
  await expect(greenhouseRuns.first()).toBeHidden();
  await sourceResultsSummary(page).press("Enter");
  await expect(greenhouseRuns.getByText("Succeeded · 3 postings")).toBeVisible();
  await expect(page.getByText("Assessment pending", { exact: true })).toHaveCount(3);

  const product = page.getByRole("link", { name: "Product Engineer", exact: true });
  await product.focus();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("dialog", { name: "Product Engineer" })).toBeVisible();
  await expect(drawer.getByRole("button", { name: "Close" })).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(drawer.getByRole("button", { name: "Dismiss" })).toBeFocused();
  await closeDrawer();
  await expect(product).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(drawer.getByText("Build accessible tools for designers.")).toBeVisible();
  await expect(drawer.getByText("Fixture Studio")).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Company website" })).toHaveAttribute("href", "https://example.com/");
  await expect(drawer.getByRole("link", { name: "Original listing" })).toHaveAttribute("href", "https://job-boards.greenhouse.io/fixture/jobs/401");
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(reviewStatus).toHaveText("Saved");
  await expect(drawer.getByRole("button", { name: "Save opportunity" })).toBeFocused();
  await closeDrawer();
  await expect(page.getByRole("link", { name: "Awaiting assessment" })).toBeFocused();

  await page.getByRole("listitem").filter({ hasText: "Platform Engineer" }).click({ position: { x: 8, y: 8 } });
  await expect(drawer.getByRole("heading", { name: "Platform Engineer" })).toBeVisible();
  const dismissedUrl = page.url();
  await drawer.getByRole("button", { name: "Dismiss" }).click();
  await expect(drawer.getByText("Dismissed", { exact: true })).toBeVisible();
  await closeDrawer();
  await expect(page.getByRole("link", { name: "Platform Engineer", exact: true })).toHaveCount(0);

  await openOpportunity("Design Engineer");
  await drawer.getByRole("button", { name: "Review later" }).click();
  await expect(reviewStatus).toHaveText("Review later");
  await closeDrawer();
  await expect(page.getByRole("link", { name: "Design Engineer", exact: true })).toHaveCount(0);
  await showView("Later Queue");
  await expect(page.getByRole("link", { name: "Design Engineer", exact: true })).toBeVisible();

  await request.post("http://127.0.0.1:3147/updated");
  await scout();
  await expect(page.getByText("Succeeded · 3 postings")).toHaveCount(2, { timeout: 20_000 });
  await page.reload();
  await expect(page.getByRole("link", { name: "Senior Design Engineer", exact: true })).toHaveCount(1);
  await showView("Saved");
  await expect(page.getByRole("link", { name: "Senior Product Engineer", exact: true })).toHaveCount(1);

  await page.setViewportSize({ width: 375, height: 812 });
  await request.post("http://127.0.0.1:3147/incomplete");
  await scout();
  await expect(page.getByText("Failed · Greenhouse returned an incomplete job list.")).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
  await expect(page.getByText("Needs verification", { exact: true })).toBeVisible();

  await request.post("http://127.0.0.1:3147/updated");
  await scout();
  await expect(page.getByText("Succeeded · 3 postings")).toHaveCount(3, { timeout: 20_000 });
  await expect(page.getByText("Open", { exact: true })).toBeVisible();

  await request.post("http://127.0.0.1:3147/failure");
  await scout();
  await expect(page.getByText("Failed · Greenhouse returned HTTP 404.")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Needs verification", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Needs verification", { exact: true })).toBeVisible();
  await page.goto(dismissedUrl);
  await expect(drawer.getByRole("heading", { name: "Senior Platform Engineer" })).toBeVisible();
  await expect(drawer.getByText("Needs verification", { exact: true })).toBeVisible();
  await expect(reviewStatus).toHaveText("Dismissed");
  await closeDrawer();
  await showView("Later Queue");
  await expect(page.getByText("Needs verification", { exact: true })).toBeVisible();

  await request.post("http://127.0.0.1:3147/closed");
  await scout();
  await expect(greenhouseRuns.getByText("Succeeded · 0 postings")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await showView("Saved");
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await openOpportunity("Senior Product Engineer");
  await expect(drawer.getByText("Closed", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Saved", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Original listing" })).toHaveAttribute("href", "https://job-boards.greenhouse.io/fixture/jobs/401");

  await page.goto(dismissedUrl);
  await expect(drawer.getByRole("heading", { name: "Senior Platform Engineer" })).toBeVisible();
  await expect(drawer.getByText("Closed", { exact: true })).toBeVisible();
  await expect(drawer.getByText("Dismissed", { exact: true })).toBeVisible();
  await closeDrawer();

  await request.post("http://127.0.0.1:3147/failure");
  await scout();
  await expect(page.getByText("Failed · Greenhouse returned HTTP 404.")).toHaveCount(2, { timeout: 20_000 });
  await showView("Saved");
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
  await showView("Awaiting assessment");

  await request.post("http://127.0.0.1:3147/reopened");
  await scout();
  await expect(page.getByText("Succeeded · 3 postings")).toHaveCount(4, { timeout: 20_000 });
  await expect(page.getByRole("link", { name: /Senior .* Engineer/ })).toHaveCount(0);
  await showView("Later Queue");
  await openOpportunity("Senior Design Engineer");
  await expect(drawer.getByText("Open", { exact: true })).toBeVisible();
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(reviewStatus).toHaveText("Saved");
  await closeDrawer();
  await expect(page.getByRole("link", { name: "Senior Design Engineer", exact: true })).toHaveCount(0);
  await showView("Saved");
  await expect(page.getByRole("link", { name: "Senior Design Engineer", exact: true })).toBeVisible();

  await expireCooldown(page);
  const otherTab = await context.newPage();
  await otherTab.goto("/?view=saved");
  await request.post("http://127.0.0.1:3147/stale");
  await openSourceResults(page);
  const previous = await greenhouseRuns.count();
  try {
    await Promise.all([scoutButton.click(), otherTab.getByRole("button", { name: "Scout now" }).click()]);
    await expect.poll(async () => (await request.get("http://127.0.0.1:3147/held")).status()).toBe(200);
    await expect(greenhouseRuns.getByText("Scouting…", { exact: true })).toBeVisible();
    await expect(scoutButton).toBeDisabled();
    await expect(otherTab.getByText("Scouting is in progress.")).toBeVisible();
    const sweepCount = () => scoutButton.evaluate(button =>
      button.getAnimations({ subtree: true }).filter(animation =>
        animation.effect?.getTiming().iterations === Infinity).length);
    await expect.poll(sweepCount).toBe(1);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect.poll(sweepCount).toBe(0);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await expect(greenhouseRuns).toHaveCount(previous + 1);
  } finally {
    await request.post("http://127.0.0.1:3147/release");
  }
  await page.bringToFront();
  await expect(greenhouseRuns.first().getByText("Succeeded · 0 postings")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Scout now available at")).toBeVisible();
  expect(await scoutButton.evaluate(button => button.getAnimations({ subtree: true }).length)).toBe(0);
});

// Runs after the review test in this file, so earlier postings already carry Review Decisions.
test("Search Preferences screen the inbox and preserve Review Decisions", async ({ page, request }) => {
  test.setTimeout(60_000);
  const drawer = page.getByRole("dialog");
  const criterion = (name: string) => page.getByRole("group", { name, exact: true });
  const job = (name: string) => page.getByRole("link", { name, exact: true });
  const evidence = (name: string) => drawer.getByRole("listitem").filter({ hasText: name });
  const showView = (name: string) => page.getByRole("navigation", { name: "Opportunity views" })
    .getByRole("link", { name, exact: true }).click();
  const save = async () => {
    await page.getByRole("button", { name: "Save preferences" }).click();
    await expect(page.getByRole("status").filter({ hasText: "Preferences saved." })).toBeVisible();
  };

  await request.post("http://127.0.0.1:3147/screening");
  await page.goto("/?view=pending");
  await expireCooldown(page);
  await scoutButton(page).click();
  await expect(job("Senior Product Engineer")).toBeVisible({ timeout: 20_000 });
  await expect(job("Senior Platform Engineer")).toBeVisible();
  await expect(job("Junior Product Engineer")).toBeVisible();

  await page.getByRole("link", { name: "Settings" }).click();
  await criterion("Role").getByLabel("Target roles").fill("Product Engineer, Design Engineer");
  await criterion("Seniority").getByLabel("Senior").check();
  await criterion("Compensation").getByLabel("Minimum annual base pay").fill("0.5");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences saved.")).toHaveCount(0);
  await criterion("Compensation").getByLabel("Minimum annual base pay").fill("150000");
  await criterion("Location").getByLabel("Country you will work from").selectOption({ label: "Mexico" });
  await criterion("Location").getByLabel("Required").check();
  await criterion("Work arrangement").getByLabel("Remote").check();
  await criterion("Work arrangement").getByLabel("Required").check();
  await save();

  await page.reload();
  await expect(criterion("Role").getByLabel("Target roles")).toHaveValue("Product Engineer, Design Engineer");
  await expect(criterion("Role").getByLabel("Preferred")).toBeChecked();
  await expect(criterion("Seniority").getByLabel("Senior")).toBeChecked();
  await expect(criterion("Compensation").getByLabel("Minimum annual base pay")).toHaveValue("150000");
  await expect(criterion("Compensation").getByLabel("Currency")).toHaveValue("USD");
  await expect(criterion("Location").getByLabel("Country you will work from")).toHaveValue("MX");
  await expect(criterion("Location").getByLabel("Required")).toBeChecked();
  await expect(criterion("Work arrangement").getByLabel("Remote")).toBeChecked();

  // An explicit conflict leaves the inbox and stays inspectable with its evidence.
  await page.getByRole("link", { name: "Opportunities", exact: true }).click();
  await showView("Awaiting assessment");
  await expect(job("Senior Platform Engineer")).toBeVisible();
  await expect(job("Senior Product Engineer")).toHaveCount(0);
  await showView("Screened out");
  await expect(job("Senior Platform Engineer")).toHaveCount(0);
  await job("Senior Product Engineer").click();
  await expect(evidence("Location")).toContainText("Required");
  await expect(evidence("Location")).toContainText("Conflict");
  await expect(evidence("Location")).toContainText("This is a US-only remote role.");
  await page.keyboard.press("Escape");

  // Preferred mismatches stay eligible.
  await showView("Awaiting assessment");
  await job("Junior Product Engineer").click();
  await expect(evidence("Location")).toContainText("Match");
  await expect(evidence("Seniority")).toContainText("Preferred");
  await expect(evidence("Seniority")).toContainText("Conflict");
  await expect(evidence("Compensation")).toContainText("Conflict");
  await page.keyboard.press("Escape");

  // "Remote" alone says nothing about countries.
  await job("Senior Platform Engineer").click();
  await expect(evidence("Location")).toContainText("Unresolved");
  await expect(evidence("Compensation")).toContainText("Unresolved");
  await expect(evidence("Work arrangement")).toContainText("Match");
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(drawer.getByRole("status")).toHaveText("Saved");
  await page.keyboard.press("Escape");

  await page.getByRole("link", { name: "Settings" }).click();
  await criterion("Location").getByLabel("Preferred").check();
  await criterion("Seniority").getByLabel("Senior").uncheck();
  await criterion("Seniority").getByLabel("Intern").check();
  await criterion("Seniority").getByLabel("Required").check();
  await save();
  await page.getByRole("link", { name: "Opportunities", exact: true }).click();
  await showView("Awaiting assessment");
  await expect(page.getByText("No opportunities awaiting assessment.")).toBeVisible();
  await showView("Saved");
  await expect(job("Senior Platform Engineer")).toBeVisible();

  await page.getByRole("link", { name: "Settings" }).click();
  await criterion("Seniority").getByLabel("Intern").uncheck();
  await save();
  await page.getByRole("link", { name: "Opportunities", exact: true }).click();
  await showView("Awaiting assessment");
  await expect(job("Senior Product Engineer")).toBeVisible();
  await expect(job("Junior Product Engineer")).toBeVisible();
  await expect(job("Senior Platform Engineer")).toHaveCount(0);
});

test("matching ranks evidence-backed fits and reuses assessments until inputs change", async ({ page, request }) => {
  test.setTimeout(90_000);
  const source = "http://127.0.0.1:3147";
  const view = (name: string) => page.getByRole("navigation", { name: "Opportunity views" })
    .getByRole("link", { name, exact: true });
  const runs = page.getByRole("region", { name: "Recent source results" });
  const scout = async (count = 4) => {
    await expireCooldown(page);
    if (await sourceResultsSummary(page).isVisible()) await openSourceResults(page);
    const latest = runs.getByRole("listitem").filter({ hasText: "Greenhouse" }).first();
    const previous = await latest.count() ? await latest.locator("time").getAttribute("datetime") : null;
    await page.getByRole("button", { name: "Scout now" }).click();
    await openSourceResults(page);
    if (previous) await expect(latest.locator("time")).not.toHaveAttribute("datetime", previous);
    await expect(latest.getByText(`Succeeded · ${count} postings`, { exact: true })).toBeVisible({ timeout: 30_000 });
  };
  const calls = async () => (await (await request.get(`${source}/matching-calls`)).json()) as {
    posting: { title: string };
    profile: string[];
  }[];

  await request.post(`${source}/matching`);
  await page.goto("/settings");
  await page.getByLabel("Country you will work from").selectOption("MX");
  await page.getByRole("group", { name: "Location", exact: true }).getByLabel("Required").check();
  await page.getByLabel("Minimum annual base pay").fill("100000");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await expect(page.getByText("Preferences saved.")).toBeVisible();

  await page.goto("/profile");
  const upload = async (name: string, contents: string) => {
    await page.getByLabel("Résumé").setInputFiles({ name, mimeType: "text/plain", buffer: Buffer.from(contents) });
    await page.getByRole("button", { name: "Import résumé" }).click();
    await expect(page.getByText(new RegExp(`draft facts? from ${name}`))).toBeVisible();
  };
  await upload("matching.txt", [
    "Built observability dashboards for distributed systems. Contact scout@example.com or +52 55 1234 5678. Home address: Avenida Paseo de la Reforma 250, Mexico City.",
    "Performed classical piano recitals.",
  ].join("\n"));
  await page.getByRole("button", { name: "Approve profile" }).click();
  await expect(page.getByRole("region", { name: "Approved facts" }).getByRole("textbox", { name: /Built observability dashboards/ })).toBeVisible();
  await upload("draft.txt", "Built observability dashboards with draft-only frameworks.");

  await page.goto("/");
  await scout();
  const inbox = page.getByRole("region", { name: "Opportunities", exact: true });
  await expect(inbox.getByRole("heading", { level: 3 })).toHaveText(["Zeta Engineer", "Alpha Engineer"]);
  await expect(inbox.getByText("Strong fit", { exact: true })).toBeVisible();
  await expect(inbox.getByText("Possible fit", { exact: true })).toBeVisible();
  const firstCalls = await calls();
  expect(firstCalls.map(({ posting }) => posting.title).sort()).toEqual(["Alpha Engineer", "Beta Engineer", "Zeta Engineer"]);
  expect(firstCalls.every(({ profile }) => profile.some((fact) => fact.includes("Built observability dashboards")))).toBe(true);
  expect(JSON.stringify(firstCalls)).not.toMatch(/scout@example\.com|1234 5678|Reforma|piano|draft-only/);

  await inbox.getByRole("link", { name: "Zeta Engineer" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByRole("heading", { name: "Fit Assessment" })).toBeVisible();
  await expect(drawer.getByText("Your observability experience aligns with the work.")).toBeVisible();
  await expect(drawer.locator("blockquote").filter({ hasText: "Build observability dashboards for distributed systems." })).toBeVisible();
  const compensation = drawer.getByRole("listitem").filter({ hasText: "Compensation" });
  await expect(compensation.getByText("Unresolved", { exact: true })).toBeVisible();
  await expect(compensation.getByText("Salary is discussed at the interview.")).toBeVisible();
  await expect(compensation.getByText("Compensation is discussed during interviews.", { exact: true })).toBeVisible();
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await page.keyboard.press("Escape");
  await view("Low fits").click();
  await expect(inbox.getByRole("link", { name: "Beta Engineer" })).toBeVisible();
  await view("Screened out").click();
  await expect(inbox.getByRole("link", { name: "Excluded Engineer" })).toBeVisible();
  await scout();
  expect(await calls()).toHaveLength(3);

  await request.post(`${source}/matching-updated`);
  await scout();
  expect((await calls()).slice(3).map(({ posting }) => posting.title)).toEqual(["Zeta Engineer"]);
  await view("Saved").click();
  await expect(inbox.getByRole("link", { name: "Zeta Engineer" })).toBeVisible();

  await page.goto("/settings");
  await page.getByLabel("Target roles").fill("Engineer");
  await page.getByRole("button", { name: "Save preferences" }).click();
  await page.goto("/");
  await expect(inbox.getByRole("link", { name: "Alpha Engineer" })).toBeVisible({ timeout: 15_000 });
  await expect.poll(async () => (await calls()).length).toBe(7);
  await page.goto("/profile");
  await page.getByRole("button", { name: "Approve profile" }).click();
  await expect.poll(async () => (await calls()).length).toBe(10);
  expect(JSON.stringify((await calls()).slice(7))).toContain("draft-only");

  await request.post(`${source}/matching-rate-limited`);
  await page.goto("/");
  await scout(6);
  expect(await calls()).toHaveLength(11);
  await view("Awaiting assessment").click();
  await expect(inbox.getByRole("heading", { level: 3 })).toHaveText(["Gamma Engineer", "Omega Engineer"]);
  await expect(inbox.getByText("Assessment pending", { exact: true })).toHaveCount(2);
  await scout(6);
  expect(await calls()).toHaveLength(11);

  // Seed accounting windows instead of spending money or waiting for a quota reset.
  const db = new Client({ connectionString: process.env.TEST_DATABASE_URL });
  await db.connect();
  try {
    await db.query("UPDATE matching_calls SET retry_after = NULL");
    await request.post(`${source}/matching-budget-limited`);
    for (const [callsToSeed, tokens, cost] of [[1, 0, 5_000_000], [1, 200_000, 0], [100, 0, 0]]) {
      const seeded = await db.query<{ id: string }>(
        `INSERT INTO matching_calls (opportunity_id, input_key, finished_at, tokens, estimated_microusd)
         SELECT sample.opportunity_id, 'fixture-limit', now(), $2, $3
         FROM (SELECT opportunity_id FROM matching_calls LIMIT 1) sample, generate_series(1, $1)
         RETURNING id`,
        [callsToSeed, tokens, cost],
      );
      await scout(6);
      expect(await calls()).toHaveLength(11);
      await expect(inbox.getByText("Assessment pending", { exact: true })).toHaveCount(2);
      await db.query("DELETE FROM matching_calls WHERE id = ANY($1::bigint[])", [seeded.rows.map(({ id }) => id)]);
    }
  } finally {
    await db.end();
  }
});

test("scouts top-level hiring roles and keeps reviews when employer listings arrive in either order", async ({ page, request }) => {
  test.setTimeout(90_000);
  const source = "http://127.0.0.1:3147";
  const recent = page.getByRole("region", { name: "Recent source results" });
  const hackerNews = recent.getByRole("listitem").filter({ hasText: "Hacker News" }).first();
  const greenhouse = recent.getByRole("listitem").filter({ hasText: "Greenhouse" }).first();
  const drawer = page.getByRole("dialog");
  const scout = async (state: string, outcome: string, employerOutcome: string) => {
    await expireCooldown(page);
    expect((await request.post(`${source}/${state}`)).ok()).toBe(true);
    if (await sourceResultsSummary(page).isVisible()) await openSourceResults(page);
    const previous = await hackerNews.count() ? await hackerNews.locator("time").getAttribute("datetime") : null;
    const button = page.getByRole("button", { name: "Scout now" });
    await button.click();
    await openSourceResults(page);
    await expect(hackerNews.locator("time")).not.toHaveAttribute("datetime", previous ?? "");
    await expect(hackerNews.getByText(outcome, { exact: true })).toBeVisible({ timeout: 25_000 });
    await expect(greenhouse.getByText(employerOutcome, { exact: true })).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText("Scout now available at")).toBeVisible({ timeout: 25_000 });
  };
  const open = (title: string) => page.getByRole("link", { name: title, exact: true }).click();
  const close = async () => {
    await drawer.getByRole("button", { name: "Close" }).click();
    await expect(drawer).toBeHidden();
    await expect(page).not.toHaveURL(/[?&]opportunity=/);
  };

  await page.goto("/?view=pending");
  await scout("hn-first", "Succeeded · 2 postings", "Failed · Greenhouse returned HTTP 404.");
  await open("Hacker News Systems Engineer");
  await expect(drawer.getByText("Needs verification", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Hacker News", exact: true })).toHaveAttribute("href", "https://news.ycombinator.com/item?id=7011");
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(drawer.getByRole("status")).toHaveText("Saved");
  const savedUrl = page.url();
  await close();
  await open("Security Engineer");
  await expect(drawer.getByRole("link", { name: "mailto:jobs@fixture.example" })).toHaveAttribute("href", "mailto:jobs@fixture.example");
  await close();
  await expect(page.getByRole("link", { name: "Support Engineer", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Data Engineer", exact: true })).toHaveCount(0);

  await scout("hn-second", "Failed · Hacker News returned HTTP 404.", "Succeeded · 3 postings");
  await page.goto("/?view=pending");
  await open("Release Engineer");
  await drawer.getByRole("button", { name: "Review later" }).click();
  await expect(drawer.getByRole("status")).toHaveText("Review later");
  await close();
  await page.goto(savedUrl);
  await expect(drawer.getByRole("heading", { name: "Systems Engineer", exact: true })).toBeVisible();
  await expect(drawer.getByText("Employer systems description.")).toBeVisible();
  await expect(drawer.getByText("Open", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("status")).toHaveText("Saved");
  await expect(drawer.getByRole("link", { name: "Original listing" })).toHaveAttribute("href", "https://job-boards.greenhouse.io/fixture/jobs/711");
  await expect(drawer.getByRole("link", { name: "Hacker News", exact: true })).toHaveAttribute("href", "https://news.ycombinator.com/item?id=7011");
  await close();

  await scout("hn-both", "Succeeded · 10 postings", "Succeeded · 3 postings");
  await page.getByRole("navigation", { name: "Opportunity views" }).getByRole("link", { name: "Later Queue" }).click();
  await open("Release Engineer");
  await expect(drawer.getByRole("status")).toHaveText("Review later");
  await expect(drawer.getByRole("link", { name: "Hacker News", exact: true })).toHaveAttribute("href", "https://news.ycombinator.com/item?id=7012");
  await close();

  await page.goto("/?view=pending");
  await expect(page.getByRole("link", { name: "Systems Engineer", exact: true })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Release Engineer", exact: true })).toHaveCount(0);
  await expect(page.getByRole("link", { name: "Security Engineer", exact: true })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Frontend Engineer", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Backend Engineer", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Design Engineer", exact: true })).toHaveCount(2);
  await open("Cloud Engineer");
  await expect(drawer.getByText("Needs verification", { exact: true })).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Original listing" })).toHaveCount(0);
  await close();
  await open("Staff Researcher");
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(drawer.getByRole("status")).toHaveText("Saved");
  await close();

  await scout("hn-edited", "Succeeded · 10 postings", "Succeeded · 3 postings");
  await expect(page.getByRole("link", { name: "Systems Engineer", exact: true })).toHaveCount(2);
  await expect(page.getByRole("link", { name: "Security Engineer", exact: true })).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Principal Researcher", exact: true })).toHaveCount(0);
  await page.getByRole("navigation", { name: "Opportunity views" }).getByRole("link", { name: "Saved" }).click();
  await expect(page.getByRole("link", { name: "Principal Researcher", exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Staff Researcher", exact: true })).toHaveCount(0);
});

test("scheduled delivery can run during manual cooldown and retries only the failing source", async ({ page, request }) => {
  test.setTimeout(60_000);
  const fixture = "http://127.0.0.1:3147";
  const runs = page.getByRole("region", { name: "Recent source results" });
  const scheduled = runs.getByRole("listitem").filter({ hasText: "Scheduled" });
  const attempts = async () => (await (await request.get(`${fixture}/scouting-attempts`)).json()) as {
    greenhouseAttempts: number[];
    hackerNewsFetches: number;
  };

  await page.goto("/?view=pending");
  await expireCooldown(page);
  await request.post(`${fixture}/failure`);
  const [manualRequest] = await Promise.all([
    page.waitForRequest((attempt) => attempt.method() === "POST" && Boolean(attempt.headers()["next-action"])),
    scoutButton(page).click(),
  ]);
  await expect(page.getByText("Scout now available at")).toBeVisible({ timeout: 20_000 });
  const cooldown = page.getByText("Scout now available at").locator("time");
  const originalCooldown = await cooldown.getAttribute("datetime");
  expect((await request.fetch(manualRequest)).ok()).toBe(true);
  await page.reload();
  await expect(cooldown).toHaveAttribute("datetime", originalCooldown ?? "");

  await request.post(`${fixture}/scouting-rate-limit`);
  const deliver = () => request.post("/api/scout/scheduled", {
    headers: {
      "ce-type": "com.vercel.queue.v2beta",
      "ce-vqsqueuename": "daily-scouting",
      "ce-vqsconsumergroup": "app_Sapi_Sscout_Sscheduled_Sroute_Dts",
      "ce-vqsmessageid": "schedule-message",
      "ce-vqsreceipthandle": "fixture-receipt",
    },
    data: { executionId: "scouting-fixture-day" },
  });
  expect((await deliver()).ok()).toBe(true);
  await expect.poll(async () => (await attempts()).greenhouseAttempts.length).toBe(1);
  await page.reload();
  await openSourceResults(page);
  await expect(scheduled.filter({ hasText: "Hacker News" }).getByText("Succeeded · 0 postings")).toBeVisible();
  await expect(scheduled.filter({ hasText: "Greenhouse" }).getByText("Scouting…")).toBeVisible();
  await expect(scoutButton(page)).toBeDisabled();

  await expect(scheduled.filter({ hasText: "Greenhouse" }).getByText("Succeeded · 3 postings")).toBeVisible({ timeout: 25_000 });
  await expect(cooldown).toHaveAttribute("datetime", originalCooldown ?? "");
  const result = await attempts();
  expect(result.hackerNewsFetches).toBe(1);
  expect(result.greenhouseAttempts).toHaveLength(3);
  expect(result.greenhouseAttempts[1] - result.greenhouseAttempts[0]).toBeGreaterThanOrEqual(5_000);
  expect(result.greenhouseAttempts[2] - result.greenhouseAttempts[1]).toBeGreaterThanOrEqual(2_000);
  await expect(page.getByText("Greenhouse last successful fetch").locator("+ dd time")).toBeVisible();
  await expect(page.getByText("Hacker News last successful fetch").locator("+ dd time")).toBeVisible();

  expect((await deliver()).ok()).toBe(true);
  await page.reload();
  await openSourceResults(page);
  await expect(scheduled).toHaveCount(5);
  expect(await attempts()).toEqual(result);
});

test("scouts configured employer boards and filters for explicit visa sponsorship", async ({ page, request }) => {
  test.setTimeout(60_000);
  await page.setViewportSize({ width: 320, height: 740 });
  const fixture = "http://127.0.0.1:3147";
  const job = (name: string) => page.getByRole("link", { name, exact: true });
  const product = job("Startup Product Engineer");
  const design = job("Startup Design Engineer");
  const infrastructure = job("Startup Infrastructure Engineer");
  const drawer = page.getByRole("dialog");
  const closeDrawer = async () => {
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(page).not.toHaveURL(/[?&]opportunity=/);
  };
  const showView = (name: string) => page.getByRole("navigation", { name: "Opportunity views" })
    .getByRole("link", { name, exact: true }).click();

  await request.post(`${fixture}/employer-boards`);
  await page.goto("/?view=pending");
  await expireCooldown(page);
  await scoutButton(page).click();
  await expect(page.getByText("Scout now available at")).toBeVisible({ timeout: 25_000 });
  await expect(product).toBeVisible();
  await expect(design).toBeVisible();
  await expect(infrastructure).toBeVisible();
  await expect(job("Unlisted Startup Engineer")).toHaveCount(0);
  await openSourceResults(page);
  const runs = page.getByRole("region", { name: "Recent source results" }).getByRole("listitem");
  for (const board of ["Lever · first", "Lever · second", "Ashby · third"]) {
    await expect(runs.filter({ hasText: board }).first()).toContainText("Succeeded · 1 posting");
  }

  await infrastructure.click();
  await expect(drawer.getByRole("link", { name: "Original listing" })).toHaveAttribute("href", "https://jobs.ashbyhq.com/third/infrastructure");
  await expect(drawer.locator("script")).toHaveCount(0);
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(drawer.getByRole("status")).toHaveText("Saved");
  await closeDrawer();

  const sponsorshipFilter = page.getByRole("link", { name: "Visa sponsorship only", exact: true });
  await sponsorshipFilter.press("Enter");
  await expect(product).toBeVisible();
  await expect(design).toHaveCount(0);
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(320);
  await product.press("Enter");
  await expect(drawer.getByRole("link", { name: "Hacker News", exact: true }))
    .toHaveAttribute("href", "https://news.ycombinator.com/item?id=7021");
  await expect(drawer.getByRole("region", { name: "Visa sponsorship" })
    .getByText("We offer visa sponsorship.", { exact: true })).toBeVisible();
  await closeDrawer();
  await expect(product).toBeFocused();
  await expect(page).toHaveURL(/visa=sponsored/);
  await product.press("Enter");
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(drawer.getByRole("status")).toHaveText("Saved");
  await closeDrawer();
  await showView("Saved");
  await expect(product).toBeVisible();
  await expect(infrastructure).toHaveCount(0);
  await page.getByRole("link", { name: "Clear visa sponsorship filter" }).click();
  await expect(infrastructure).toBeVisible();

  await request.post(`${fixture}/employer-boards-updated`);
  await expireCooldown(page);
  await scoutButton(page).click();
  await expect(page.getByText("Scout now available at")).toBeVisible({ timeout: 25_000 });
  await expect(product.locator("xpath=ancestor::li")).toContainText("Closed");
  await expect(infrastructure.locator("xpath=ancestor::li")).toContainText("Needs verification");
  await showView("Awaiting assessment");
  await expect(design).toBeVisible();
});
