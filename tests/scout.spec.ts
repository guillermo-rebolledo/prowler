import { expect, test } from "@playwright/test";

test("review decisions follow an Opportunity through a Greenhouse refresh", async ({ page, context, request }) => {
  test.setTimeout(60_000);
  const drawer = page.getByRole("dialog");
  const reviewStatus = drawer.getByRole("status");
  const scout = () => page.getByRole("button", { name: "Scout now" }).click();
  const openOpportunity = (name: string) => page.getByRole("link", { name, exact: true }).click();
  const closeDrawer = async () => {
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
  };
  const showView = (name: string) => page.getByRole("navigation", { name: "Opportunity views" })
    .getByRole("link", { name, exact: true }).click();

  await page.goto("/");
  await expect(page.getByText("No opportunities awaiting assessment.")).toBeVisible();
  await expect(page.getByText("No scouting runs yet.")).toBeVisible();
  await scout();
  await expect(page.getByText("Succeeded · 3 postings")).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByText("Succeeded · 3 postings")).toBeVisible();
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

  await openOpportunity("Platform Engineer");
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
  await expect(page.getByText("Succeeded · 0 postings")).toBeVisible({ timeout: 20_000 });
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

  const otherTab = await context.newPage();
  await otherTab.goto("/?view=saved");
  await request.post("http://127.0.0.1:3147/stale");
  await scout();
  try {
    await expect.poll(async () => (await request.get("http://127.0.0.1:3147/held")).status()).toBe(200);
    await expect(page.getByText("Scouting…", { exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Scout now" })).toBeDisabled();
    await request.post("http://127.0.0.1:3147/updated");
    await otherTab.getByRole("button", { name: "Scout now" }).click();
    await expect(otherTab.getByText("Succeeded · 3 postings")).toHaveCount(5, { timeout: 10_000 });
  } finally {
    await request.post("http://127.0.0.1:3147/release");
  }
  await page.bringToFront();
  await expect(page.getByText("Superseded by a newer source result")).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText("Open", { exact: true })).toHaveCount(2);
});
