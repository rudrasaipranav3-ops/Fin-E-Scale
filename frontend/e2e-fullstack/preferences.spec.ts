import { expect, test, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";

const EMAIL = "e2e@fin-e-scale.test";
const PASSWORD = "E2ePassword!2345";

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

test.beforeEach(() => {
  resetE2EData();
});

test.afterAll(() => {
  resetE2EData();
});

test("applies saved dashboard preferences to the dashboard", async ({
  page,
}) => {
  await login(page);

  const main = page.locator("main[data-dashboard-density]");

  await expect(main).toHaveAttribute(
    "data-dashboard-density",
    "comfortable"
  );

  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();

  const horizonSelect = page.getByLabel("Default forecast horizon");
  const rangeSelect = page.getByLabel("Default date range");
  const densitySelect = page.getByLabel("Dashboard density");

  await expect(horizonSelect).toHaveValue("30");
  await expect(rangeSelect).toHaveValue("30d");
  await expect(densitySelect).toHaveValue("comfortable");

  await horizonSelect.selectOption("60");
  await rangeSelect.selectOption("90d");
  await densitySelect.selectOption("compact");

  const saveResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/settings") &&
      response.request().method() === "PATCH" &&
      response.status() === 200
  );

  await page
    .getByRole("button", { name: "Save Preferences", exact: true })
    .click();
  await saveResponse;

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Settings saved successfully." })
  ).toBeVisible();

  await page
    .getByRole("button", { name: "Back to Dashboard", exact: true })
    .click();

  await expect(page).toHaveURL(/\/dashboard/, { timeout: 20_000 });
  await expect(
    page.getByRole("heading", { name: "Welcome back, E2E." })
  ).toBeVisible({ timeout: 20_000 });

  await expect(main).toHaveAttribute(
    "data-dashboard-density",
    "compact"
  );
  await expect(page.locator(".print-report")).toHaveCSS(
    "padding",
    "20px"
  );
  await expect(page.locator(".dashboard-card").first()).toHaveCSS(
    "padding",
    "16px"
  );

  const forecastResponsePromise = page.waitForResponse(
    (response) =>
      response
        .url()
        .includes("/api/analytics/forecasting/run") &&
      response.request().method() === "POST" &&
      response.status() === 200
  );

  await page
    .locator("aside nav")
    .getByRole("button", { name: "Sales Forecasting", exact: true })
    .click();

  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Sales Forecasting",
      exact: true,
    })
  ).toBeVisible();

  const forecastResponse = await forecastResponsePromise;

  expect(forecastResponse.request().postDataJSON()).toEqual({
    horizon: 60,
  });

  await expect(
    page.getByRole("combobox", { name: "Forecast horizon" })
  ).toHaveValue("60");
  await expect(
    page.getByText("60-day horizon", { exact: true })
  ).toBeVisible();
  await expect(
    page.locator('[data-metric="MAE"]')
  ).toHaveText("₹18.50");

  const activeHistoryRange = page.getByRole("button", {
    name: "Last 90 Days",
    exact: true,
  });

  await expect(activeHistoryRange).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(
    page.getByRole("button", { name: "Last 180 Days", exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Last 60 Days", exact: true })
  ).toHaveCount(0);
});

test("falls back to default dashboard preferences when settings cannot load", async ({
  page,
}) => {
  await page.route("**/api/settings", async (route) => {
    if (route.request().method() === "GET") {
      await route.fulfill({
        status: 500,
        contentType: "application/json",
        body: JSON.stringify({
          success: false,
          message: "Unable to load settings.",
        }),
      });
      return;
    }

    await route.continue();
  });

  await login(page);

  await expect(
    page.locator("main[data-dashboard-density]")
  ).toHaveAttribute("data-dashboard-density", "comfortable");

  const forecastResponsePromise = page.waitForResponse(
    (response) =>
      response
        .url()
        .includes("/api/analytics/forecasting/run") &&
      response.request().method() === "POST" &&
      response.status() === 200
  );

  await page
    .locator("aside nav")
    .getByRole("button", { name: "Sales Forecasting", exact: true })
    .click();

  const forecastResponse = await forecastResponsePromise;

  expect(forecastResponse.request().postDataJSON()).toEqual({
    horizon: 30,
  });

  await expect(
    page.getByRole("combobox", { name: "Forecast horizon" })
  ).toHaveValue("30");
  await expect(
    page.getByRole("button", { name: "Last 30 Days", exact: true })
  ).toHaveAttribute("aria-pressed", "true");
});
