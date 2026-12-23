import { expect, test, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";

const ADMIN_EMAIL = "e2e-admin@fin-e-scale.test";
const ADMIN_PASSWORD = "E2eAdminPassword!2345";
const USER_EMAIL = "e2e@fin-e-scale.test";
const USER_PASSWORD = "E2ePassword!2345";

async function login(page: Page, email: string, password: string) {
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

test.beforeEach(() => {
  resetE2EData();
});

test.afterAll(() => {
  resetE2EData();
});

test("admin can manage user roles from settings", async ({ page }) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);

  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "User Management" })
  ).toBeVisible();

  const selfRole = page.getByLabel(`Role for ${ADMIN_EMAIL}`);
  await expect(selfRole).toBeVisible();
  await expect(selfRole).toBeDisabled();

  const userRole = page.getByLabel(`Role for ${USER_EMAIL}`);
  await expect(userRole).toBeVisible();
  await expect(userRole).toHaveValue("user");

  await userRole.selectOption("admin");

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "User role updated successfully." })
  ).toBeVisible();
  await expect(userRole).toHaveValue("admin");

  await userRole.selectOption("user");

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "User role updated successfully." })
  ).toBeVisible();
  await expect(userRole).toHaveValue("user");
});

test("admin can delete a user account with email confirmation", async ({
  page,
}) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);

  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 2, name: "User Management" })
  ).toBeVisible();

  const deleteButton = page.getByRole("button", {
    name: `Delete account for ${USER_EMAIL}`,
  });

  await expect(deleteButton).toBeVisible({ timeout: 20_000 });
  await expect(
    page.getByRole("button", {
      name: `Delete account for ${ADMIN_EMAIL}`,
    })
  ).toHaveCount(0);

  await deleteButton.click();

  const dialog = page.getByRole("dialog", {
    name: "Delete user account",
  });
  const confirmInput = dialog.getByLabel(
    `Type ${USER_EMAIL} to confirm`
  );
  const confirmDelete = dialog.getByRole("button", {
    name: "Delete account",
    exact: true,
  });

  const cancelButton = dialog.getByRole("button", {
    name: "Cancel",
    exact: true,
  });

  await expect(dialog).toBeVisible();
  await expect(confirmInput).toBeVisible();
  await expect(confirmInput).toBeFocused();
  await expect(confirmDelete).toBeDisabled();

  await confirmInput.fill("wrong@fin-e-scale.test");
  await expect(confirmDelete).toBeDisabled();

  await page.keyboard.press("Tab");
  await expect(cancelButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(confirmInput).toBeFocused();

  await cancelButton.click();
  await expect(dialog).toBeHidden();
  await expect(deleteButton).toBeVisible();
  await expect(deleteButton).toBeFocused();

  await deleteButton.click();
  await expect(dialog).toBeVisible();
  await confirmInput.fill(`  ${USER_EMAIL.toUpperCase()}  `);
  await expect(confirmDelete).toBeEnabled();

  const deleteResponse = page.waitForResponse((response) => {
    if (response.request().method() !== "DELETE") {
      return false;
    }

    const url = new URL(response.url());

    return url.pathname.startsWith("/api/admin/users/");
  });
  const monitoringRefresh = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/monitoring/overview") &&
      response.request().method() === "GET" &&
      response.status() === 200
  );

  await confirmDelete.click();

  expect((await deleteResponse).status()).toBe(200);
  await monitoringRefresh;

  await expect(dialog).toBeHidden();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "User account deleted successfully." })
  ).toBeVisible();
  await expect(page.getByText(USER_EMAIL, { exact: true })).toHaveCount(0);
  await expect(deleteButton).toHaveCount(0);
});

test("admin can view aggregate platform monitoring without account detail", async ({
  page,
}) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);

  await page.goto("/settings");

  const heading = page.getByRole("heading", {
    level: 2,
    name: "Platform Monitoring",
  });

  await expect(heading).toBeVisible();

  const card = heading.locator("xpath=ancestor::section[1]");
  const accounts = card.locator('[data-metric="Platform Accounts"]');
  const models = card.locator('[data-metric="Platform Models"]');
  const signals = card.locator('[data-metric="Platform Active Signals"]');
  const alerts = card.locator('[data-metric="Platform Monitoring Alerts"]');

  await expect(accounts).toBeVisible({ timeout: 20_000 });

  const accountTotal = Number((await accounts.textContent())?.trim());

  expect(accountTotal).toBeGreaterThanOrEqual(2);
  await expect(models).toHaveText(/^\d+$/);
  await expect(signals).toHaveText(/^\d+$/);
  await expect(alerts).toHaveText(/^\d+$/);
  await expect(
    card.getByText("Revenue drift across accounts", { exact: true })
  ).toBeVisible();

  const cardText = await card.innerText();

  expect(cardText).not.toContain(ADMIN_EMAIL);
  expect(cardText).not.toContain(USER_EMAIL);
  expect(cardText).not.toContain("E2E Analyst");
  expect(cardText).not.toContain("Alice Johnson");
  expect(cardText).not.toContain("E2E Commerce Dataset");

  const refreshResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/admin/monitoring/overview") &&
      response.request().method() === "GET" &&
      response.status() === 200
  );

  await card
    .getByRole("button", { name: "Refresh platform monitoring" })
    .click();
  await refreshResponse;

  await expect(accounts).toBeVisible();
});

test("standard users do not see admin controls", async ({ page }) => {
  await login(page, USER_EMAIL, USER_PASSWORD);

  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "User Management" })
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "Platform Monitoring" })
  ).toHaveCount(0);
});
