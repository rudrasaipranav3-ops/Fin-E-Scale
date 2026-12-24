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

function metric(page: Page, title: string) {
  return page.locator(`[data-metric="${title}"]`);
}

async function openTab(page: Page, navLabel: string, heading: string) {
  await page
    .locator("aside")
    .getByRole("button", { name: navLabel, exact: true })
    .click();

  await expect(
    page.getByRole("heading", { level: 2, name: heading, exact: true })
  ).toBeVisible();
}

test.beforeAll(() => {
  resetE2EData();
});

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(["clipboard-read", "clipboard-write"]);
});

test("signs in and renders the seeded dashboard", async ({ page }) => {
  await login(page);

  await expect(metric(page, "Total Revenue")).toHaveText("₹1,328.40");
  await expect(metric(page, "Orders")).toHaveText("6");
  await expect(metric(page, "Customers")).toHaveText("4");
  await expect(metric(page, "Avg. Order Value")).toHaveText("₹221.40");

  const content = page.locator(".print-report");
  await expect(
    content.getByText("ORD-E2E-1006", { exact: true })
  ).toBeVisible();
  await expect(content.getByText("Alice Johnson").first()).toBeVisible();

  const bell = page.getByRole("button", {
    name: /Notifications, \d+ unread/,
  });

  await expect(bell).toBeVisible();
  await bell.click();

  const notifications = page.getByRole("dialog", { name: "Notifications" });

  await expect(notifications).toBeVisible();
  await expect(
    notifications.getByText("High churn risk detected", { exact: true })
  ).toBeVisible();
  await expect(
    notifications.getByText("Forecast ready for review", { exact: true })
  ).toBeVisible();
});

test("renders every analytics module with seeded results", async ({ page }) => {
  await login(page);

  await openTab(page, "Customer Segmentation", "Customer Segmentation");
  await expect(metric(page, "Segmented Customers")).toHaveText("4");
  await expect(page.getByText("Champions", { exact: true })).toBeVisible();

  await openTab(page, "Churn Prediction", "Churn Prediction");
  await expect(metric(page, "Customers Evaluated")).toHaveText("4");
  await expect(metric(page, "Predicted Churn Rate")).toHaveText("50.00%");
  await expect(page.getByText("Carol Williams", { exact: true })).toBeVisible();

  await openTab(page, "Customer Lifetime Value", "Customer Lifetime Value");
  await expect(
    page.getByText("Alice Johnson", { exact: true }).first()
  ).toBeVisible();
  await expect(
    page.getByText("₹2,400.00", { exact: true }).first()
  ).toBeVisible();

  await openTab(page, "Market Basket", "Market Basket Analysis");
  await expect(metric(page, "Transactions")).toHaveText("6");
  await expect(
    page.getByText("Wireless Headphones", { exact: true }).first()
  ).toBeVisible();

  await openTab(page, "Recommendations", "Product Recommendations");
  await expect(metric(page, "Recommendations")).toHaveText("4");
  await expect(
    page.getByText("Mechanical Keyboard", { exact: true }).first()
  ).toBeVisible();

  await openTab(page, "Sales Forecasting", "Sales Forecasting");
  await expect(metric(page, "MAE")).toHaveText("₹18.50");
});

test("opens a customer 360 drawer from dashboard search", async ({ page }) => {
  await login(page);

  await page
    .getByRole("button", { name: /Search dashboard/ })
    .click();

  const palette = page.getByRole("dialog", { name: "Command palette" });

  await expect(palette).toBeVisible();
  await palette.getByRole("textbox", { name: "Search" }).fill("Alice");
  await palette.getByRole("button", { name: /Alice Johnson/ }).click();

  const drawer = page.getByRole("dialog", { name: "Alice Johnson" });

  await expect(drawer).toBeVisible();
  await expect(
    drawer.getByText("Champions", { exact: true })
  ).toBeVisible();

  await expect(
    drawer
      .getByText("Total orders", { exact: true })
      .locator("..")
      .getByText("3", { exact: true })
  ).toBeVisible();

  await expect(
    drawer.getByText("ORD-E2E-1001", { exact: true })
  ).toBeVisible();
  await expect(
    drawer.getByText("Mechanical Keyboard", { exact: true })
  ).toBeVisible();

  await drawer.getByRole("button", { name: "Close", exact: true }).click();
  await expect(drawer).toBeHidden();
});

test("exports CSV and copies a shareable link", async ({ page }) => {
  await login(page);

  const recentOrdersCard = page
    .getByRole("heading", { name: "Recent Orders" })
    .locator("xpath=ancestor::div[contains(@class,'rounded-2xl')][1]");

  const exportButton = recentOrdersCard.getByRole("button", {
    name: "Export",
    exact: true,
  });

  await exportButton.click();

  const downloadPromise = page.waitForEvent("download");

  await page.getByRole("menuitem", { name: "Export CSV" }).click();

  const download = await downloadPromise;

  expect(download.suggestedFilename()).toBe("recent-orders.csv");
  await expect(
    page.getByRole("status").filter({ hasText: "CSV exported" })
  ).toBeVisible();

  await exportButton.click();
  await page.getByRole("menuitem", { name: "Copy share link" }).click();

  await expect(
    page.getByRole("status").filter({ hasText: "Link copied" })
  ).toBeVisible();

  await expect
    .poll(() => page.evaluate(() => navigator.clipboard.readText()))
    .toBe(page.url());
});

test("rejects invalid credentials without creating a session", async ({
  page,
}) => {
  await page.goto("/auth");
  await page.locator('input[type="email"]').fill(EMAIL);
  await page.locator('input[type="password"]').fill("WrongPassword!1");
  await page
    .locator("form")
    .getByRole("button", { name: "Login", exact: true })
    .click();

  await expect(
    page.getByText("Invalid email or password.", { exact: true })
  ).toBeVisible();
  await expect(page).toHaveURL(/\/auth$/);
});

test("logs out and protects the dashboard again", async ({ page }) => {
  await login(page);

  expect((await getThemePreferenceCookie(page.context()))?.value).toBe(
    "dark"
  );

  await page.getByRole("button", { name: "Logout", exact: true }).click();

  await expect(page).toHaveURL(/\/auth$/);
  await expect(
    page.getByRole("heading", { name: "Welcome back" })
  ).toBeVisible();
  expect(await getThemePreferenceCookie(page.context())).toBeNull();

  await page.goto("/dashboard");
  await expect(page).toHaveURL(/\/auth$/, { timeout: 15_000 });
});
