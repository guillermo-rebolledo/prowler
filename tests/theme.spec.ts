import { expect, test } from "@playwright/test";

test.use({ hasTouch: true });

test("themes follow the system or persist an explicit choice across pages", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "dark" });
  await page.setViewportSize({ width: 320, height: 740 });
  await page.goto("/");

  const theme = page.getByRole("button", { name: "Theme" });
  const body = page.locator("body");
  const openGroup = async (group: string) => {
    await theme.tap();
    await page.getByRole("menuitem", { name: group }).tap();
  };
  const choose = async (group: string, label: string) => {
    await openGroup(group);
    await page.getByRole("menuitemradio", { name: label }).tap();
    await expect(theme).toHaveAttribute("aria-expanded", "false");
  };

  await expect(body).toHaveCSS("background-color", "rgb(30, 30, 46)");
  await expect.poll(() => body.evaluate(() =>
    document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  const settingsLink = page.getByRole("navigation", { name: "Sections" }).getByRole("link", { name: "Settings" });
  const settingsBounds = await settingsLink.boundingBox();
  const themeBounds = await theme.boundingBox();
  expect(themeBounds!.x).toBeGreaterThanOrEqual(settingsBounds!.x + settingsBounds!.width);

  await choose("Catppuccin", "Catppuccin Latte");
  await expect(body).toHaveCSS("background-color", "rgb(230, 233, 239)");
  await settingsLink.click();
  await expect(page.getByRole("heading", { name: "Settings", exact: true })).toBeVisible();
  await page.reload();
  await expect(body).toHaveCSS("background-color", "rgb(230, 233, 239)");
  const settingsInput = page.getByRole("spinbutton", { name: "Minimum annual base pay" });
  await expect(settingsInput).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");

  await page.emulateMedia({ colorScheme: "light" });
  await openGroup("Catppuccin");
  await expect(page.getByRole("menuitemradio", { name: "Catppuccin Latte" })).toBeChecked();
  await page.getByRole("menuitemradio", { name: "Catppuccin Mocha" }).tap();
  await expect(body).toHaveCSS("background-color", "rgb(30, 30, 46)");
  await expect(settingsInput).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.reload();
  await expect(body).toHaveCSS("background-color", "rgb(30, 30, 46)");

  await theme.press("Enter");
  const standard = page.getByRole("menuitem", { name: "Standard" });
  await expect(page.getByRole("menuitem", { name: "Prowler" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await expect(standard).toBeFocused();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByRole("menuitemradio", { name: "Standard Light" })).toBeFocused();
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Enter");
  await expect(theme).toBeFocused();
  await expect(body).toHaveCSS("background-color", "rgb(18, 18, 18)");
  await expect(body).toHaveCSS("color", "rgb(250, 250, 250)");
  await expect(settingsInput).not.toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.reload();
  await expect(body).toHaveCSS("background-color", "rgb(18, 18, 18)");

  await page.emulateMedia({ colorScheme: "dark" });
  await settingsInput.evaluate((input) => {
    const observer = new MutationObserver(() => {
      input.dataset.themeBackgroundAtSwitch = getComputedStyle(input).backgroundColor;
      observer.disconnect();
    });
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
  });
  await choose("Standard", "Standard Light");
  await expect(body).toHaveCSS("background-color", "rgb(250, 250, 250)");
  await expect(settingsInput).toHaveAttribute("data-theme-background-at-switch", "rgba(0, 0, 0, 0)");
  await expect(body).toHaveCSS("color", "rgb(23, 23, 23)");
  await expect(settingsInput).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
  await page.emulateMedia({ colorScheme: "light" });

  await choose("Prowler", "Prowler Light");
  await expect(body).toHaveCSS("background-color", "rgb(246, 245, 239)");
  await choose("Prowler", "System");
  await expect(body).toHaveCSS("background-color", "rgb(246, 245, 239)");
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(body).toHaveCSS("background-color", "rgb(30, 30, 46)");
});
