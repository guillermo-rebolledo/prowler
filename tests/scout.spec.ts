import { expect, test } from "@playwright/test";

test("a Greenhouse Opportunity can be discovered, inspected, saved, and replayed", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.getByText("No scouting runs yet.")).toBeVisible();
  await page.getByRole("button", { name: "Scout now" }).click();
  await expect(page.getByText("Succeeded · 1 posting")).toBeVisible({ timeout: 20_000 });

  await page.reload();
  await expect(page.getByText("Succeeded · 1 posting")).toBeVisible();
  await expect(page.getByText("Assessment pending", { exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Product Engineer" }).click();
  const drawer = page.getByRole("dialog");
  await expect(drawer.getByText("Build accessible tools for designers.")).toBeVisible();
  await expect(drawer.getByText("Fixture Studio")).toBeVisible();
  await expect(drawer.getByRole("link", { name: "Company website" })).toHaveAttribute("href", "https://example.com/");
  await expect(drawer.getByRole("link", { name: "Original listing" })).toHaveAttribute("href", "https://job-boards.greenhouse.io/fixture/jobs/401");
  await drawer.getByRole("button", { name: "Save opportunity" }).click();
  await expect(drawer.getByText("Saved", { exact: true })).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await page.getByRole("link", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("link", { name: "Product Engineer" })).toHaveCount(1);

  await page.getByRole("button", { name: "Scout now" }).click();
  await expect(page.getByText("Succeeded · 1 posting")).toHaveCount(2, { timeout: 20_000 });
  await page.reload();
  await expect(page.getByRole("link", { name: "Product Engineer" })).toHaveCount(1);
  await page.getByRole("link", { name: "Awaiting assessment" }).click();
  await expect(page.getByRole("link", { name: "Product Engineer" })).toHaveCount(0);

  await request.post("http://127.0.0.1:3147/failure");
  await page.getByRole("button", { name: "Scout now" }).click();
  await expect(page.getByText("Failed · Greenhouse returned HTTP 404.")).toBeVisible({ timeout: 20_000 });
  await page.reload();
  await expect(page.getByText("Failed · Greenhouse returned HTTP 404.")).toBeVisible();
  await page.getByRole("link", { name: "Saved", exact: true }).click();
  await expect(page.getByRole("link", { name: "Product Engineer" })).toHaveCount(1);
});
