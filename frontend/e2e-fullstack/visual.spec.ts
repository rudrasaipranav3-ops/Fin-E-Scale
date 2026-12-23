import { expect, test, type Page } from "@playwright/test";

import { setThemePreference, type Theme } from "../e2e/support/axe";
import {
  applyVisualStyles,
  expectVisualSnapshot,
} from "../e2e/support/visual";
import { resetE2EData } from "./support/seed";
import { setAccountThemePreference } from "./support/theme";

const EMAIL = "e2e@fin-e-scale.test";
const PASSWORD = "E2ePassword!2345";

test.use({ viewport: { width: 1440, height: 900 } });

test.beforeAll(() => {
  resetE2EData();
});

async function login(page: Page) {
  await page.goto("/auth");

  await expect(
    page.getByRole("heading", { name: "Welcome back" })
  ).toBeVisible();

  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page
    .locator("form")
    .getByRole("button", { name: "Login", exact: true })
    .click();

  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
  await expect(
    page.getByRole("heading", { name: "Welcome back, E2E." })
  ).toBeVisible({ timeout: 20_000 });
}

const THEMES: Theme[] = ["dark", "light"];

for (const theme of THEMES) {
  test(`dashboard, command palette, and customer drawer match snapshots — ${theme} theme`, async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await setThemePreference(page, theme);
    await login(page);
    await setAccountThemePreference(page, theme);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Welcome back, E2E." })
    ).toBeVisible({ timeout: 20_000 });
    await applyVisualStyles(page);

    await expect(page.locator("html")).toHaveClass(
      theme === "dark" ? /dark/ : /^(?!.*dark)/
    );

    await expectVisualSnapshot(
      page,
      `dashboard-${theme}.png`
    );

    const palette = page.getByRole("dialog", { name: "Command palette" });

    await page
      .getByRole("button", { name: /Search dashboard/ })
      .click();
    await expect(palette).toBeVisible();
    await expectVisualSnapshot(
      page,
      `command-palette-${theme}.png`,
      { fullPage: false }
    );

    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();

    await page
      .getByRole("button", { name: /Search dashboard/ })
      .click();
    await palette.getByRole("textbox", { name: "Search" }).fill("Alice");
    await palette.getByRole("button", { name: /Alice Johnson/ }).click();

    const drawer = page.getByRole("dialog", { name: "Alice Johnson" });

    await expect(drawer).toBeVisible();
    await expect(
      drawer.getByText("ORD-E2E-1001", { exact: true })
    ).toBeVisible();
    await expectVisualSnapshot(
      page,
      `customer-drawer-${theme}.png`,
      { fullPage: false }
    );
  });
}
