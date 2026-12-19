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

test("standard users do not see admin controls", async ({ page }) => {
  await login(page, USER_EMAIL, USER_PASSWORD);

  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "User Management" })
  ).toHaveCount(0);
});
