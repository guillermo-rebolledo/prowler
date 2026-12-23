import { expect, test } from "@playwright/test";

test("themes follow the system or persist an explicit choice across pages", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");

  const theme = page.getByRole("combobox", { name: "Theme" });
  const body = page.locator("body");
  await expect(theme).toHaveValue("system");
  await expect(body).toHaveCSS("background-color", "rgb(30, 30, 46)");
  await expect.poll(() => body.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);

  await theme.selectOption("latte");
  await expect(body).toHaveCSS("background-color", "rgb(230, 233, 239)");
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.reload();
  await expect(theme).toHaveValue("latte");
  await expect(body).toHaveCSS("background-color", "rgb(230, 233, 239)");
  const settingsInput = page.getByRole("spinbutton", { name: "Minimum annual base pay" });
  await expect(settingsInput).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await page.emulateMedia({ colorScheme: "light" });
  await theme.selectOption("mocha");
  await expect(body).toHaveCSS("background-color", "rgb(30, 30, 46)");
  await expect(settingsInput).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.reload();
  await expect(theme).toHaveValue("mocha");

  await theme.selectOption("prowler");
  await expect(body).toHaveCSS("background-color", "rgb(246, 245, 239)");
  await theme.selectOption("system");
  await expect(body).toHaveCSS("background-color", "rgb(246, 245, 239)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(body).toHaveCSS("background-color", "rgb(30, 30, 46)");
});
