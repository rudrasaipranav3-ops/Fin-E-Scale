import { readFile } from "node:fs/promises";

import { expect, test, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";

const EMAIL = "e2e@fin-e-scale.test";
const PASSWORD = "E2ePassword!2345";
const ADMIN_EMAIL = "e2e-admin@fin-e-scale.test";
const API_URL = process.env.NEXT_PUBLIC_API_URL || "http://localhost:5001";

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

function getExportCard(page: Page) {
  return page.locator("section").filter({
    has: page.getByRole("heading", {
      level: 2,
      name: "Account Data Export",
      exact: true,
    }),
  });
}

test.beforeEach(() => {
  resetE2EData();
});

test.afterEach(() => {
  resetE2EData();
});

test("downloads only the signed-in account data as a JSON attachment", async ({
  page,
}) => {
  await login(page);
  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();

  const exportCard = getExportCard(page);
  const exportButton = exportCard.getByRole("button", {
    name: "Export account data",
    exact: true,
  });

  await expect(exportButton).toBeVisible();
  await expect(exportButton).toBeEnabled();

  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/account/export") &&
      response.request().method() === "GET"
  );
  const downloadPromise = page.waitForEvent("download");

  await exportButton.click();

  const response = await responsePromise;
  const download = await downloadPromise;

  expect(response.status()).toBe(200);

  const headers = response.headers();

  expect(headers["cache-control"]).toBe("no-store");
  expect(headers["content-type"]).toMatch(
    /^application\/json;\s*charset=utf-8/i
  );

  const filename = download.suggestedFilename();

  expect(filename).toMatch(
    /^fin-e-scale-account-export-\d{4}-\d{2}-\d{2}\.json$/
  );
  expect(headers["content-disposition"]).toBe(
    `attachment; filename="${filename}"`
  );

  const downloadPath = await download.path();

  expect(downloadPath).toBeTruthy();

  const raw = await readFile(downloadPath as string, "utf8");
  const exported = JSON.parse(raw);

  expect(exported.formatVersion).toBe(1);
  expect(exported.exportedAt).toMatch(
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/
  );
  expect(filename).toBe(
    `fin-e-scale-account-export-${exported.exportedAt.slice(0, 10)}.json`
  );

  expect(exported.account).toMatchObject({
    id: "e2e-analyst",
    name: "E2E Analyst",
    email: EMAIL,
    role: "user",
    isVerified: true,
  });
  expect(exported.account).not.toHaveProperty("passwordHash");
  expect(exported.account).not.toHaveProperty("resetOtps");

  expect(exported.settings).toMatchObject({
    forecastAlerts: true,
    riskAlerts: true,
    recommendationAlerts: true,
    emailNotifications: true,
    theme: "dark",
    dashboardDensity: "comfortable",
    defaultForecastHorizon: 30,
    defaultDateRange: "30d",
  });
  expect(exported.settings).not.toHaveProperty("userId");

  expect(exported.datasets).toHaveLength(1);
  expect(exported.datasets[0]).toMatchObject({
    id: "e2e-dataset",
    name: "E2E Commerce Dataset",
    originalName: "e2e-transactions.csv",
  });
  expect(exported.datasets[0]).not.toHaveProperty("userId");

  expect(exported.customers).toHaveLength(4);
  expect(exported.customers.map((customer: { name: string }) => customer.name)).toContain(
    "Alice Johnson"
  );
  expect(exported.products).toHaveLength(4);
  expect(exported.products.map((product: { name: string }) => product.name)).toContain(
    "Wireless Headphones"
  );

  expect(exported.orders.length).toBeGreaterThanOrEqual(4);
  expect(
    exported.orders.map((order: { externalId: string }) => order.externalId)
  ).toContain("ORD-E2E-1001");

  const firstOrder = exported.orders.find(
    (order: { externalId: string }) => order.externalId === "ORD-E2E-1001"
  );

  expect(firstOrder.totalAmount).toBe(279.97);
  expect(firstOrder.items.length).toBe(2);
  expect(
    firstOrder.items.map((item: { productId: string }) => item.productId)
  ).toContain("e2e-product-headphones");

  expect(exported.analytics.segments.length).toBeGreaterThan(0);
  expect(exported.analytics.churnPredictions.length).toBeGreaterThan(0);
  expect(exported.analytics.clvPredictions.length).toBeGreaterThan(0);
  expect(exported.analytics.recommendations.length).toBeGreaterThan(0);
  expect(exported.analytics.marketBasketAnalyses).toHaveLength(1);
  expect(exported.analytics.marketBasketAnalyses[0]).toMatchObject({
    id: "e2e-market-basket",
    associationRuleCount: 1,
  });
  expect(exported.analytics.marketBasketAnalyses[0].rules).toHaveLength(1);
  expect(exported.analytics.marketBasketAnalyses[0].rules[0]).toMatchObject({
    id: "e2e-market-basket-rule",
    lift: 1.8,
  });
  expect(exported.analytics.salesForecasts.length).toBeGreaterThan(0);

  expect(exported.notifications.length).toBeGreaterThan(0);
  expect(
    exported.notifications.map((notification: { title: string }) => notification.title)
  ).toContain("Forecast ready for review");

  expect(raw).not.toContain("passwordHash");
  expect(raw).not.toContain("otpHash");
  expect(raw).not.toContain("resetOtps");
  expect(raw).not.toContain(PASSWORD);
  expect(raw).not.toContain(ADMIN_EMAIL);
  expect(raw).not.toContain("e2e-admin");

  await expect(
    exportCard
      .getByRole("status")
      .filter({ hasText: `Account data export downloaded: ${filename}` })
  ).toBeVisible();
  await expect(exportButton).toBeEnabled();
});

test("shows a recoverable error when the account export fails", async ({
  page,
}) => {
  await login(page);
  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();

  let releaseExport!: () => void;
  const exportGate = new Promise<void>((resolve) => {
    releaseExport = resolve;
  });

  await page.route("**/api/auth/account/export", async (route) => {
    await exportGate;
    await route.fulfill({
      status: 500,
      contentType: "application/json",
      headers: {
        "Cache-Control": "no-store",
      },
      body: JSON.stringify({
        success: false,
        authenticated: false,
        message: "Unable to export account data.",
      }),
    });
  });

  const exportCard = getExportCard(page);
  const exportButton = exportCard.getByRole("button", {
    name: "Export account data",
    exact: true,
  });

  await expect(exportButton).toHaveAccessibleName("Export account data");
  await expect(exportButton).toBeEnabled();

  await exportButton.click();

  const busyButton = exportCard.getByRole("button");

  await expect(busyButton).toBeDisabled();
  await expect(busyButton).toHaveText("Exporting...");
  await expect(busyButton).toHaveAccessibleName("Exporting...");

  releaseExport();

  await expect(exportCard.getByRole("alert")).toContainText(
    "Unable to export account data."
  );
  await expect(exportButton).toBeEnabled();
  await expect(exportButton).toHaveAccessibleName("Export account data");
});

test("redirects to auth when the account export is unauthorized", async ({
  page,
}) => {
  await login(page);
  await page.goto("/settings");

  await expect(
    page.getByRole("heading", { level: 1, name: "Settings", exact: true })
  ).toBeVisible();

  const exportCard = getExportCard(page);
  const exportButton = exportCard.getByRole("button", {
    name: "Export account data",
    exact: true,
  });

  await expect(exportButton).toBeVisible();

  await page.context().clearCookies();

  const unauthorizedApi = await page.request.get(
    `${API_URL}/api/auth/account/export`
  );

  expect(unauthorizedApi.status()).toBe(401);
  expect(await unauthorizedApi.json()).toEqual({
    success: false,
    authenticated: false,
    message: "Authentication required.",
  });

  const responsePromise = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/auth/account/export") &&
      response.request().method() === "GET"
  );

  await exportButton.click();

  const response = await responsePromise;

  expect(response.status()).toBe(401);

  await expect(page).toHaveURL(/\/auth$/, { timeout: 15_000 });
  await expect(
    page.getByRole("heading", { name: "Welcome back" })
  ).toBeVisible();
});
