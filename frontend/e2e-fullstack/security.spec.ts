import { expect, test, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";

const EMAIL = "e2e@fin-e-scale.test";
const PASSWORD = "E2ePassword!2345";
const NEW_PASSWORD = "E2ePassword!6789";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";

async function login(page: Page, password = PASSWORD) {
  await page.goto("/auth");

  await expect(
    page.getByRole("heading", { name: "Welcome back" })
  ).toBeVisible();

  await page.locator('input[type="email"]').fill(EMAIL);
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

test.afterEach(() => {
  resetE2EData();
});

test("changing password revokes other sessions and reissues the current session", async ({
  page,
  browser,
}) => {
  await login(page);

  const origin = new URL(page.url()).origin;
  const secondContext = await browser.newContext({ baseURL: origin });
  const secondPage = await secondContext.newPage();

  try {
    await login(secondPage);

    await page.goto("/settings");

    await expect(
      page.getByRole("heading", { level: 1, name: "Settings", exact: true })
    ).toBeVisible();

    const trigger = page.getByRole("button", {
      name: "Change Password",
      exact: true,
    });

    await trigger.click();

    const dialog = page.getByRole("dialog", {
      name: "Change Password",
    });

    await expect(dialog).toBeVisible();
    await expect(
      dialog.getByText(/Changing it signs out all other sessions\./i)
    ).toBeVisible();

    const currentPasswordInput = dialog.getByLabel("Current password", {
      exact: true,
    });

    await expect(currentPasswordInput).toBeFocused();

    await page.keyboard.press("Shift+Tab");
    await expect(
      dialog.getByRole("button", { name: "Change Password", exact: true })
    ).toBeFocused();

    await page.keyboard.press("Tab");
    await expect(currentPasswordInput).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(trigger).toBeFocused();

    await trigger.click();
    await expect(dialog).toBeVisible();
    await expect(currentPasswordInput).toBeFocused();

    await currentPasswordInput.fill(PASSWORD);
    await dialog.getByLabel("New password", { exact: true }).fill(NEW_PASSWORD);
    await dialog
      .getByLabel("Confirm new password", { exact: true })
      .fill(NEW_PASSWORD);

    const changeResponsePromise = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/auth/change-password") &&
        response.request().method() === "POST"
    );

    await dialog
      .getByRole("button", { name: "Change Password", exact: true })
      .click();

    const changeResponse = await changeResponsePromise;

    expect(changeResponse.status()).toBe(200);
    await expect(dialog.getByRole("status")).toContainText(
      "Other sessions have been signed out."
    );

    await page.goto("/dashboard");
    await expect(page).toHaveURL(/\/dashboard/);
    await expect(
      page.getByRole("heading", { name: "Welcome back, E2E." })
    ).toBeVisible({ timeout: 20_000 });

    const staleSessionResponse = await secondPage.request.get(
      `${API_URL}/api/auth/me`
    );

    expect(staleSessionResponse.status()).toBe(401);

    const staleSessionBody = await staleSessionResponse.json();

    expect(staleSessionBody.success).toBe(false);
    expect(staleSessionBody.authenticated).toBe(false);

    await secondPage.goto("/settings");
    await expect(secondPage).toHaveURL(/\/auth$/, { timeout: 15_000 });

    await secondPage.locator('input[type="email"]').fill(EMAIL);
    await secondPage.locator('input[type="password"]').fill(PASSWORD);
    await secondPage
      .locator("form")
      .getByRole("button", { name: "Login", exact: true })
      .click();

    await expect(
      secondPage.getByText("Invalid email or password.", { exact: true })
    ).toBeVisible();

    await secondPage.locator('input[type="password"]').fill(NEW_PASSWORD);
    await secondPage
      .locator("form")
      .getByRole("button", { name: "Login", exact: true })
      .click();

    await expect(secondPage).toHaveURL(/\/dashboard/, { timeout: 20_000 });
    await expect(
      secondPage.getByRole("heading", { name: "Welcome back, E2E." })
    ).toBeVisible({ timeout: 20_000 });
  } finally {
    await secondContext.close();
  }
});
