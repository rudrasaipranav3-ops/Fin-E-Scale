import { expect, test, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";
import { getThemePreferenceCookie } from "./support/theme";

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

test("deletes own account with password and email confirmation", async ({
  page,
}) => {
  await login(page);
  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();

  const trigger = page.getByRole("button", {
    name: "Delete your account",
    exact: true,
  });

  await trigger.click();

  const dialog = page.getByRole("dialog", {
    name: "Delete your account",
  });

  const emailInput = dialog.getByLabel(
    `Type ${EMAIL} to confirm`,
    { exact: true }
  );
  const passwordInput = dialog.getByLabel("Current password", {
    exact: true,
  });
  const cancelButton = dialog.getByRole("button", {
    name: "Cancel",
    exact: true,
  });
  const confirmButton = dialog.getByRole("button", {
    name: "Permanently delete account",
    exact: true,
  });

  await expect(dialog).toBeVisible();
  await expect(emailInput).toBeFocused();
  await expect(passwordInput).toBeVisible();
  await expect(confirmButton).toBeDisabled();

  await page.keyboard.press("Shift+Tab");
  await expect(cancelButton).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(emailInput).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(passwordInput).toBeFocused();

  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(trigger).toBeFocused();

  await trigger.click();
  await expect(dialog).toBeVisible();
  await expect(emailInput).toBeFocused();

  await emailInput.fill("wrong@fin-e-scale.test");
  await passwordInput.fill("WrongPassword!2345");
  await expect(confirmButton).toBeDisabled();

  await emailInput.fill(`  ${EMAIL.toUpperCase()}  `);
  await expect(confirmButton).toBeEnabled();

  const rejectedResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/account") &&
      response.request().method() === "DELETE"
  );

  await confirmButton.click();

  expect((await rejectedResponse).status()).toBe(400);
  await expect(dialog.getByRole("alert")).toContainText(
    "Current password is incorrect."
  );
  await expect(dialog).toBeVisible();

  const stillAuthenticated = await page.request.get(
    `${API_URL}/api/auth/me`
  );

  expect(stillAuthenticated.status()).toBe(200);

  await passwordInput.fill(PASSWORD);
  await expect(confirmButton).toBeEnabled();

  const deleteResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/account") &&
      response.request().method() === "DELETE"
  );

  await confirmButton.click();

  expect((await deleteResponse).status()).toBe(200);

  await expect(page).toHaveURL(/\/auth$/, { timeout: 15_000 });
  await expect(
    page.getByRole("heading", { name: "Welcome back" })
  ).toBeVisible();
  expect(await getThemePreferenceCookie(page.context())).toBeNull();

  const browserCookies = await page.context().cookies();
  expect(
    browserCookies.find((cookie) => cookie.name === "auth_token")
  ).toBeUndefined();

  const deletedSession = await page.request.get(
    `${API_URL}/api/auth/me`
  );

  expect(deletedSession.status()).toBe(401);

  await page.goto("/settings");
  await expect(page).toHaveURL(/\/auth$/, { timeout: 15_000 });

  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page
    .locator("form")
    .getByRole("button", { name: "Login", exact: true })
    .click();

  await expect(
    page.getByText("Invalid email or password.", { exact: true })
  ).toBeVisible();
});
