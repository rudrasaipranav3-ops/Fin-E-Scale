import { expect, test, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";

const USER_EMAIL = "e2e@fin-e-scale.test";
const USER_PASSWORD = "E2ePassword!2345";
const ADMIN_EMAIL = "e2e-admin@fin-e-scale.test";
const ADMIN_PASSWORD = "E2eAdminPassword!2345";

async function login(page: Page, email = USER_EMAIL, password = USER_PASSWORD) {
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

function metric(page: Page, title: string) {
  return page.locator(`[data-metric="${title}"]`);
}

async function openMonitoring(page: Page) {
  await page
    .locator("aside nav")
    .getByRole("button", { name: "Model Monitoring", exact: true })
    .click();

  await expect(
    page.getByRole("heading", { level: 2, name: "Model Monitoring", exact: true })
  ).toBeVisible();
}

test.beforeAll(() => {
  resetE2EData();
});

test.afterAll(() => {
  resetE2EData();
});

test("renders model health, coverage, and revenue drift signals", async ({
  page,
}) => {
  await login(page);
  await openMonitoring(page);

  await expect(page).toHaveURL(/tab=monitoring/);
  await expect(metric(page, "Models Reporting")).toHaveText("6 / 6");
  await expect(metric(page, "Average Coverage")).toHaveText("87.5%");
  await expect(page.locator("[data-model]")).toHaveCount(6);

  const content = page.locator(".print-report");
  await expect(content.getByText("E2E Commerce Dataset")).toBeVisible();
  await expect(content.getByText("6 completed orders")).toBeVisible();

  const drift = page.getByRole("region", {
    name: "Revenue Drift Signal",
  });

  await expect(drift).toBeVisible();
  await expect(drift.getByText("Critical", { exact: true })).toBeVisible();
  await expect(drift.getByText("+478.4%", { exact: true })).toBeVisible();
  await expect(drift.getByText("+200.0%", { exact: true })).toBeVisible();
  await expect(drift.getByText("₹748.96", { exact: true })).toBeVisible();
  await expect(drift.getByText("₹129.49", { exact: true })).toBeVisible();
  await expect(
    drift.getByText(/Revenue spiked 478\.4% versus the previous 28-day window/)
  ).toBeVisible();

  const segmentation = page.locator('[data-model="segmentation"]');
  await expect(segmentation).toBeVisible();
  await expect(
    segmentation.getByRole("heading", { name: "Customer Segmentation" })
  ).toBeVisible();
  await expect(segmentation.getByText("100.0%", { exact: true })).toBeVisible();

  const churn = page.locator('[data-model="churn"]');
  await expect(churn).toBeVisible();
  await expect(churn.getByText("churn-v1", { exact: true })).toBeVisible();
  await expect(churn.getByText("50.0%", { exact: true }).first()).toBeVisible();
  await expect(
    churn.locator('[data-signal="high_churn_risk_concentration"]')
  ).toContainText("50% of evaluated customers are high churn risk");

  const clv = page.locator('[data-model="clv"]');
  await expect(clv).toBeVisible();
  await expect(clv.getByText("₹4,710.00", { exact: true })).toBeVisible();
  await expect(clv.getByText("66.8%", { exact: true })).toBeVisible();

  const recommendations = page.locator('[data-model="recommendations"]');
  await expect(recommendations).toBeVisible();
  await expect(
    recommendations.getByText("50.0%", { exact: true })
  ).toBeVisible();
  await expect(
    recommendations.locator('[data-signal="partial_customer_coverage"]')
  ).toContainText("covers 50% of customers");

  const marketBasket = page.locator('[data-model="marketBasket"]');
  await expect(marketBasket).toBeVisible();
  await expect(marketBasket.getByText("basket-v1", { exact: true })).toBeVisible();
  await expect(marketBasket.getByText("1.80", { exact: true })).toBeVisible();

  const forecasting = page.locator('[data-model="forecasting"]');
  await expect(forecasting).toBeVisible();
  await expect(forecasting.getByText("v4.1", { exact: true })).toBeVisible();
  await expect(forecasting.getByText("7 days", { exact: true })).toBeVisible();
  await expect(forecasting.getByText("₹1,661.20", { exact: true })).toBeVisible();
  await expect(forecasting.getByText("7.90%", { exact: true })).toBeVisible();
  await expect(forecasting.getByText("30", { exact: true })).toBeVisible();
});

test("supports deep links and refreshes monitoring data", async ({ page }) => {
  await login(page);

  await page.goto("/dashboard?tab=monitoring");

  await expect(
    page.getByRole("heading", { level: 2, name: "Model Monitoring", exact: true })
  ).toBeVisible();
  await expect(metric(page, "Models Reporting")).toHaveText("6 / 6");
  await expect(
    page.locator("aside nav").getByRole("button", {
      name: "Model Monitoring",
      exact: true,
    })
  ).toHaveAttribute("aria-current", "page");

  const refreshResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/monitoring/overview") &&
      response.request().method() === "GET" &&
      response.status() === 200
  );

  await page
    .getByRole("button", { name: "Refresh model monitoring" })
    .click();
  await refreshResponse;

  await expect(metric(page, "Models Reporting")).toHaveText("6 / 6");
  await expect(
    page.getByRole("button", { name: "Refresh model monitoring" })
  ).toBeEnabled();
});

test("checks model alerts and shows deduplicated monitoring notifications", async ({
  page,
}) => {
  await login(page);
  await openMonitoring(page);

  const bell = page.getByRole("button", { name: /^Notifications/ });

  await expect(bell).toHaveAttribute("aria-label", /2 unread/);

  const firstSync = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/monitoring/alerts") &&
      response.request().method() === "POST" &&
      response.status() === 200
  );

  await page
    .getByRole("button", { name: "Check alerts for model health signals" })
    .click();
  await firstSync;

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: /\d+ new alerts? added to notifications\./ })
  ).toBeVisible();
  await expect(bell).not.toHaveAttribute("aria-label", /, 2 unread/);

  const updatedLabel = await bell.getAttribute("aria-label");

  await bell.click();

  const notifications = page.getByRole("dialog", { name: "Notifications" });

  await expect(notifications).toBeVisible();
  await expect(
    notifications.getByText("Critical: Revenue drift detected", {
      exact: true,
    })
  ).toBeVisible();
  await expect(
    notifications.getByText(
      /^(Warning|Critical): Churn Prediction — High churn risk concentration$/
    )
  ).toBeVisible();

  await page.keyboard.press("Escape");
  await expect(notifications).toBeHidden();

  const secondSync = page.waitForResponse(
    (response) =>
      response.url().endsWith("/api/monitoring/alerts") &&
      response.request().method() === "POST" &&
      response.status() === 200
  );

  await page
    .getByRole("button", { name: "Check alerts for model health signals" })
    .click();
  await secondSync;

  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "Active model alerts are already up to date." })
  ).toBeVisible();
  await expect(bell).toHaveAttribute("aria-label", updatedLabel ?? "");
});

test("shows an empty monitoring state for accounts without datasets", async ({
  page,
}) => {
  await login(page, ADMIN_EMAIL, ADMIN_PASSWORD);

  await openMonitoring(page);

  await expect(metric(page, "Overall Health")).toHaveText("No data");
  await expect(metric(page, "Models Reporting")).toHaveText("0 / 6");
  await expect(
    page.getByText("No model outputs yet", { exact: true })
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Revenue Drift Signal" }).getByText(
      "Insufficient data",
      { exact: true }
    )
  ).toBeVisible();
  await expect(page.locator('[data-model="forecasting"]')).toContainText(
    "No persisted run yet"
  );
});
