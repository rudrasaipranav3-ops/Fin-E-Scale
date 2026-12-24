import { expect, test, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";
import { getThemePreferenceCookie } from "./support/theme";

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
    page
      .getByText("Forecast Days", { exact: true })
      .locator("..")
      .getByText("60", { exact: true })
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

  await expect(
    page.getByText("Historical Revenue", { exact: true }).first()
  ).toBeVisible();

  const historyTable = page.getByRole("region", {
    name: /Forecast details table/,
  });

  await expect(historyTable).toBeVisible();
  await expect(
    page.getByText(/Showing 1\s*–\s*10\s*of 90/)
  ).toBeVisible();
  await expect(historyTable.locator("tbody tr")).toHaveCount(10);
  await expect(
    page.getByText("No historical revenue available", { exact: true })
  ).toHaveCount(0);

  const extendedHistoryRange = page.getByRole("button", {
    name: "Last 180 Days",
    exact: true,
  });

  await extendedHistoryRange.click();
  await expect(extendedHistoryRange).toHaveAttribute(
    "aria-pressed",
    "true"
  );
  await expect(
    page.getByText(/Showing 1\s*\u2013\s*10\s*of 180/)
  ).toBeVisible();
  await expect(historyTable.locator("tbody tr")).toHaveCount(10);

  await page
    .getByRole("button", { name: "All History", exact: true })
    .click();
  await expect(
    page.getByText(/Showing 1\s*\u2013\s*10\s*of 365/)
  ).toBeVisible();
  await expect(historyTable.locator("tbody tr")).toHaveCount(10);

  await page
    .getByRole("button", { name: "Last 7 Days", exact: true })
    .click();
  await expect(
    page.getByText(/Showing 1\s*–\s*7\s*of 7/)
  ).toBeVisible();
  await expect(historyTable.locator("tbody tr")).toHaveCount(7);

  await activeHistoryRange.click();
  await expect(
    activeHistoryRange
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.getByText(/Showing 1\s*–\s*10\s*of 90/)
  ).toBeVisible();
});

test("syncs account color theme across signed-in browser sessions", async ({
  page,
  browser,
}) => {
  await login(page);
  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();

  const themeSelect = page.getByLabel("Color theme", { exact: true });

  await expect(themeSelect).toHaveValue("dark");
  await expect(page.locator("html")).toHaveClass(/dark/);

  const initialThemeCookie = await getThemePreferenceCookie(page.context());

  expect(initialThemeCookie?.value).toBe("dark");
  expect(initialThemeCookie?.httpOnly).toBe(false);
  expect(initialThemeCookie?.path).toBe("/");
  expect(initialThemeCookie?.sameSite.toLowerCase()).toBe("lax");

  const firstThemeSave = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/settings") &&
      response.request().method() === "PATCH" &&
      response.status() === 200
  );

  await themeSelect.selectOption("light");
  await firstThemeSave;

  await expect(page.locator("html")).not.toHaveClass(/dark/);
  await expect(themeSelect).toHaveValue("light");
  await expect
    .poll(() => page.evaluate(() => localStorage.getItem("theme")))
    .toBe("light");
  await expect
    .poll(async () => (await getThemePreferenceCookie(page.context()))?.value)
    .toBe("light");

  const secondContext = await browser.newContext();

  try {
    const secondPage = await secondContext.newPage();

    await login(secondPage);
    await expect(secondPage.locator("html")).not.toHaveClass(/dark/);
    expect((await getThemePreferenceCookie(secondContext))?.value).toBe(
      "light"
    );

    await secondPage.evaluate(() =>
      window.localStorage.removeItem("theme")
    );
    await secondPage.route("**/api/settings", async (route) => {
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
    await secondPage.reload();
    await expect(
      secondPage.getByRole("heading", { name: "Welcome back, E2E." })
    ).toBeVisible({ timeout: 20_000 });
    await expect(secondPage.locator("html")).not.toHaveClass(/dark/);
    await expect
      .poll(() =>
        secondPage.evaluate(
          () => document.documentElement.style.colorScheme
        )
      )
      .toBe("light");
    await expect
      .poll(() => secondPage.evaluate(() => localStorage.getItem("theme")))
      .toBeNull();
    await secondPage.unroute("**/api/settings");

    await secondPage.goto("/settings");
    await expect(
      secondPage.getByRole("heading", {
        level: 1,
        name: "Settings",
        exact: true,
      })
    ).toBeVisible();
    await expect(secondPage.locator("html")).not.toHaveClass(/dark/);
    const secondPageThemeSelect = secondPage.getByLabel("Color theme", {
      exact: true,
    });

    await expect(secondPageThemeSelect).toHaveValue("light");

    await secondPage.emulateMedia({ colorScheme: "light" });

    const systemThemeSave = secondPage.waitForResponse(
      (response) =>
        response.url().endsWith("/api/settings") &&
        response.request().method() === "PATCH" &&
        response.status() === 200
    );

    await secondPageThemeSelect.selectOption("system");
    await systemThemeSave;

    await expect(secondPage.locator("html")).not.toHaveClass(/dark/);
    await expect(secondPageThemeSelect).toHaveValue("system");
    await expect
      .poll(() => secondPage.evaluate(() => localStorage.getItem("theme")))
      .toBe("system");
    await expect
      .poll(async () => (await getThemePreferenceCookie(secondContext))?.value)
      .toBe("system");

    await secondPage.emulateMedia({ colorScheme: "dark" });
    await expect(secondPage.locator("html")).toHaveClass(/dark/);
    await expect(secondPageThemeSelect).toHaveValue("system");
    await expect
      .poll(() => secondPage.evaluate(() => localStorage.getItem("theme")))
      .toBe("system");

    await secondPage.reload();
    await expect(
      secondPage.getByRole("heading", {
        level: 1,
        name: "Settings",
        exact: true,
      })
    ).toBeVisible();
    await expect(secondPage.locator("html")).toHaveClass(/dark/);
    await expect(secondPageThemeSelect).toHaveValue("system");

    const secondThemeSave = secondPage.waitForResponse(
      (response) =>
        response.url().endsWith("/api/settings") &&
        response.request().method() === "PATCH" &&
        response.status() === 200
    );

    await secondPage
      .getByRole("button", { name: "Toggle color theme", exact: true })
      .click();
    await secondThemeSave;

    await expect(secondPage.locator("html")).not.toHaveClass(/dark/);
    await expect(secondPageThemeSelect).toHaveValue("light");
    await expect
      .poll(() => secondPage.evaluate(() => localStorage.getItem("theme")))
      .toBe("light");
    await expect
      .poll(async () => (await getThemePreferenceCookie(secondContext))?.value)
      .toBe("light");

    await secondPage.reload();
    await expect(
      secondPage.getByRole("heading", {
        level: 1,
        name: "Settings",
        exact: true,
      })
    ).toBeVisible();
    await expect(secondPage.locator("html")).not.toHaveClass(/dark/);
    await expect(secondPageThemeSelect).toHaveValue("light");

    await secondPage.goto("/dashboard");
    await expect(
      secondPage.getByRole("heading", { name: "Welcome back, E2E." })
    ).toBeVisible({ timeout: 20_000 });
    await expect(secondPage.locator("html")).not.toHaveClass(/dark/);

    const dashboardThemeSave = secondPage.waitForResponse(
      (response) =>
        response.url().endsWith("/api/settings") &&
        response.request().method() === "PATCH" &&
        response.status() === 200
    );

    await secondPage
      .getByRole("button", { name: "Toggle color theme", exact: true })
      .click();
    await dashboardThemeSave;

    await expect(secondPage.locator("html")).toHaveClass(/dark/);
    await expect
      .poll(() => secondPage.evaluate(() => localStorage.getItem("theme")))
      .toBe("dark");
    await expect
      .poll(async () => (await getThemePreferenceCookie(secondContext))?.value)
      .toBe("dark");

    await secondPage.reload();
    await expect(
      secondPage.getByRole("heading", { name: "Welcome back, E2E." })
    ).toBeVisible({ timeout: 20_000 });
    await expect(secondPage.locator("html")).toHaveClass(/dark/);
  } finally {
    await secondContext.close();
  }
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
  await expect(
    page.getByText(/Showing 1\s*–\s*10\s*of 30/)
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: /Forecast details table/ })
      .locator("tbody tr")
  ).toHaveCount(10);
});
