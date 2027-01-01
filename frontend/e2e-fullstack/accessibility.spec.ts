import { expect, test, type Page } from "@playwright/test";

import {
  expectNoSeriousAccessibilityViolations,
  setThemePreference,
  waitForVisualStability,
  type Theme,
} from "../e2e/support/axe";
import { resetE2EData } from "./support/seed";
import { setAccountThemePreference } from "./support/theme";

const EMAIL = "e2e@fin-e-scale.test";
const PASSWORD = "E2ePassword!2345";
const ADMIN_EMAIL = "e2e-admin@fin-e-scale.test";
const ADMIN_PASSWORD = "E2eAdminPassword!2345";

async function login(
  page: Page,
  email = EMAIL,
  password = PASSWORD
) {
  await page.goto("/auth");

  await expect(
    page.getByRole("heading", { name: "Welcome back" })
  ).toBeVisible();

  await page.locator('input[type="email"]').fill(email);
  await page.locator('input[type="password"]').fill(password);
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

test.beforeEach(() => {
  resetE2EData();
});

test.afterAll(() => {
  resetE2EData();
});

for (const theme of THEMES) {
  test(`dashboard, command palette, and customer drawer pass axe — ${theme} theme`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await setThemePreference(page, theme);
    await login(page);
    await setAccountThemePreference(page, theme);
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "Welcome back, E2E." })
    ).toBeVisible({ timeout: 20_000 });
    await waitForVisualStability(page);

    await expect(page.locator("html")).toHaveClass(
      theme === "dark" ? /dark/ : /^(?!.*dark)/
    );

    // Overview with KPIs, recent orders, charts, and top products.
    await expectNoSeriousAccessibilityViolations(page);

    // Notification center dialog with filters, seeded items, and footer actions.
    const bell = page.getByRole("button", { name: /^Notifications/ });

    await bell.click();

    const notifications = page.getByRole("dialog", { name: "Notifications" });

    await expect(notifications).toBeVisible();
    await expect(
      notifications.getByText("Forecast ready for review", { exact: true })
    ).toBeVisible();
    await expect(
      notifications.getByRole("searchbox", { name: "Search notifications" })
    ).toBeVisible();
    await expect(
      notifications.getByRole("combobox", { name: "Sort notifications" })
    ).toBeVisible();
    await expect(
      notifications.getByRole("combobox", { name: "Filter by priority" })
    ).toBeVisible();
    await expect(notifications.getByLabel("From date")).toBeVisible();
    await expect(notifications.getByLabel("To date")).toBeVisible();
    await expect(
      notifications.getByRole("combobox", { name: "Per page" })
    ).toBeVisible();
    await expect(
      notifications.getByRole("combobox", { name: "Clear read scope" })
    ).toBeVisible();
    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);

    await page.keyboard.press("Escape");
    await expect(notifications).toBeHidden();

    // Command palette dialog.
    await page
      .getByRole("button", { name: /Search dashboard/ })
      .click();

    const palette = page.getByRole("dialog", { name: "Command palette" });

    await expect(palette).toBeVisible();
    await expect(palette.getByRole("textbox", { name: "Search" })).toBeFocused();
    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);

    await page.keyboard.press("Escape");
    await expect(palette).toBeHidden();

    // Customer 360 drawer with loaded profile content.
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
    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);

    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();

    // Every analytics module.
    const modules = [
      "Customer Segmentation",
      "Churn Prediction",
      "Customer Lifetime Value",
      "Market Basket",
      "Recommendations",
      "Sales Forecasting",
      "Model Monitoring",
    ];

    for (const moduleName of modules) {
      await page
        .locator("aside nav")
        .getByRole("button", { name: moduleName, exact: true })
        .click();

      await expect(
        page.getByRole("heading", { level: 2, name: moduleName }).first()
      ).toBeVisible();

      await waitForVisualStability(page);
      await expectNoSeriousAccessibilityViolations(page);
    }
  });
}

for (const theme of THEMES) {
  test(`standard user settings and account export pass axe — ${theme} theme`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await setThemePreference(page, theme);
    await login(page);
    await setAccountThemePreference(page, theme);
    await page.goto("/settings");

    await expect(
      page.getByRole("heading", { level: 1, name: "Settings", exact: true })
    ).toBeVisible();
    await expect(page.locator("html")).toHaveClass(
      theme === "dark" ? /dark/ : /^(?!.*dark)/
    );
    await expect(
      page.getByRole("heading", {
        level: 2,
        name: "Account Data Export",
        exact: true,
      })
    ).toBeVisible();
    await expect(
      page.getByRole("button", {
        name: "Export account data",
        exact: true,
      })
    ).toBeVisible();

    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);
  });
}

for (const theme of THEMES) {
  test(`admin platform monitoring settings pass axe — ${theme} theme`, async ({
    page,
  }) => {
    test.setTimeout(60_000);
    await setThemePreference(page, theme);
    await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);
    await setAccountThemePreference(page, theme);
    await page.goto("/settings");

    await expect(
      page.getByRole("heading", { level: 1, name: "Settings", exact: true })
    ).toBeVisible();
    await expect(page.locator("html")).toHaveClass(
      theme === "dark" ? /dark/ : /^(?!.*dark)/
    );
    await expect(
      page.getByRole("heading", { level: 2, name: "Platform Monitoring" })
    ).toBeVisible({ timeout: 20_000 });
    await expect(
      page.locator('[data-metric="Platform Accounts"]')
    ).toBeVisible({ timeout: 20_000 });

    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);

    const changePasswordTrigger = page.getByRole("button", {
      name: "Change Password",
      exact: true,
    });

    await changePasswordTrigger.click();

    const passwordDialog = page.getByRole("dialog", {
      name: "Change Password",
    });

    await expect(passwordDialog).toBeVisible();
    await expect(
      passwordDialog.getByLabel("Current password")
    ).toBeFocused();
    await expect(
      passwordDialog.getByText(/signs out all other sessions/i)
    ).toBeVisible();

    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);

    await passwordDialog
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(passwordDialog).toBeHidden();

    const deleteButton = page.getByRole("button", {
      name: `Delete account for ${EMAIL}`,
    });

    await expect(deleteButton).toBeVisible({ timeout: 20_000 });
    await deleteButton.click();

    const deleteDialog = page.getByRole("dialog", {
      name: "Delete user account",
    });

    await expect(deleteDialog).toBeVisible();
    await expect(
      deleteDialog.getByLabel(`Type ${EMAIL} to confirm`)
    ).toBeFocused();

    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);

    await deleteDialog
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(deleteDialog).toBeHidden();

    const selfDeleteTrigger = page.getByRole("button", {
      name: "Delete your account",
      exact: true,
    });

    await selfDeleteTrigger.click();

    const selfDeleteDialog = page.getByRole("dialog", {
      name: "Delete your account",
    });

    await expect(selfDeleteDialog).toBeVisible();
    await expect(
      selfDeleteDialog.getByLabel(`Type ${ADMIN_EMAIL} to confirm`)
    ).toBeFocused();
    await expect(
      selfDeleteDialog.getByLabel("Current password", { exact: true })
    ).toBeVisible();

    await waitForVisualStability(page);
    await expectNoSeriousAccessibilityViolations(page);

    await selfDeleteDialog
      .getByRole("button", { name: "Cancel", exact: true })
      .click();
    await expect(selfDeleteDialog).toBeHidden();
  });
}
