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

function waitForNotificationList(
  page: Page,
  predicate: (params: URLSearchParams) => boolean
) {
  return page.waitForResponse((response) => {
    if (
      response.request().method() !== "GET" ||
      response.status() !== 200
    ) {
      return false;
    }

    const url = new URL(response.url());

    return (
      url.pathname === "/api/notifications" && predicate(url.searchParams)
    );
  });
}

test.beforeEach(() => {
  resetE2EData();
});

test.afterAll(() => {
  resetE2EData();
});

test("filters, marks read, and clears read notifications", async ({
  page,
}) => {
  await login(page);

  const bell = page.getByRole("button", { name: /^Notifications/ });

  await expect(bell).toHaveAttribute(
    "aria-label",
    "Notifications, 2 unread"
  );
  await bell.click();

  const dialog = page.getByRole("dialog", { name: "Notifications" });

  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("Forecast ready for review", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("High churn risk detected", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Recommendations refreshed", { exact: true })
  ).toBeVisible();

  const filterGroup = dialog.getByRole("group", {
    name: "Filter notifications",
  });

  await expect(
    filterGroup.getByRole("button", { name: "All", exact: true })
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.getByText("2 unread · 3 notifications", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Showing 3 of 3", { exact: true })
  ).toBeVisible();

  const unreadResponse = waitForNotificationList(
    page,
    (params) => params.get("status") === "unread"
  );

  await filterGroup
    .getByRole("button", { name: "Unread", exact: true })
    .click();
  await unreadResponse;

  await expect(
    filterGroup.getByRole("button", { name: "Unread", exact: true })
  ).toHaveAttribute("aria-pressed", "true");
  await expect(
    dialog.getByText("Forecast ready for review", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("High churn risk detected", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Recommendations refreshed", { exact: true })
  ).toHaveCount(0);
  await expect(
    dialog.getByText("Showing 2 of 2", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Clear read", exact: true })
  ).toBeHidden();

  const riskResponse = waitForNotificationList(
    page,
    (params) => params.get("type") === "risk"
  );

  await filterGroup
    .getByRole("button", { name: "Risk", exact: true })
    .click();
  await riskResponse;

  await expect(
    dialog.getByText("High churn risk detected", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Forecast ready for review", { exact: true })
  ).toHaveCount(0);
  await expect(
    dialog.getByText("Showing 1 of 1", { exact: true })
  ).toBeVisible();

  const monitoringResponse = waitForNotificationList(
    page,
    (params) => params.get("type") === "monitoring"
  );

  await filterGroup
    .getByRole("button", { name: "Monitoring", exact: true })
    .click();
  await monitoringResponse;

  await expect(
    dialog.getByText("No matching notifications", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText(
      "No monitoring notifications match this filter. Try another filter or show everything.",
      { exact: true }
    )
  ).toBeVisible();

  const showAllResponse = waitForNotificationList(
    page,
    (params) =>
      params.get("offset") === "0" &&
      !params.has("status") &&
      !params.has("type")
  );

  await dialog.getByRole("button", { name: "Show all", exact: true }).click();
  await showAllResponse;

  await expect(
    dialog.getByText("Recommendations refreshed", { exact: true })
  ).toBeVisible();

  const unreadAgainResponse = waitForNotificationList(
    page,
    (params) => params.get("status") === "unread"
  );

  await filterGroup
    .getByRole("button", { name: "Unread", exact: true })
    .click();
  await unreadAgainResponse;

  const markReadResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().endsWith("/read") &&
      response.status() === 200
  );

  await dialog
    .getByRole("button", {
      name: "Mark Forecast ready for review as read",
      exact: true,
    })
    .click();
  await markReadResponse;

  await expect(
    dialog.getByText("Forecast ready for review", { exact: true })
  ).toHaveCount(0);
  await expect(
    dialog.getByText("High churn risk detected", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Showing 1 of 1", { exact: true })
  ).toBeVisible();
  await expect(bell).toHaveAttribute("aria-label", "Notifications, 1 unread");

  const allAgainResponse = waitForNotificationList(
    page,
    (params) =>
      params.get("offset") === "0" &&
      !params.has("status") &&
      !params.has("type")
  );

  await filterGroup.getByRole("button", { name: "All", exact: true }).click();
  await allAgainResponse;

  await expect(
    dialog.getByText("Showing 3 of 3", { exact: true })
  ).toBeVisible();

  const clearReadResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "DELETE" &&
      response.url().endsWith("/api/notifications/read") &&
      response.status() === 200
  );
  const refreshAfterClearResponse = waitForNotificationList(
    page,
    (params) =>
      params.get("offset") === "0" &&
      !params.has("status") &&
      !params.has("type")
  );

  await dialog.getByRole("button", { name: "Clear read", exact: true }).click();
  await clearReadResponse;
  await refreshAfterClearResponse;

  await expect(
    dialog.getByText("High churn risk detected", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Forecast ready for review", { exact: true })
  ).toHaveCount(0);
  await expect(
    dialog.getByText("Recommendations refreshed", { exact: true })
  ).toHaveCount(0);
  await expect(
    dialog.getByText("Showing 1 of 1", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Clear read", exact: true })
  ).toBeHidden();
  await expect(
    dialog.getByText("1 unread · 1 notification", { exact: true })
  ).toBeVisible();

  const markAllResponse = page.waitForResponse(
    (response) =>
      response.request().method() === "PATCH" &&
      response.url().endsWith("/api/notifications/read-all") &&
      response.status() === 200
  );

  await dialog
    .getByRole("button", { name: "Mark all read", exact: true })
    .click();
  await markAllResponse;

  await expect(bell).toHaveAttribute("aria-label", "Notifications");
  await expect(
    dialog.getByText("1 unread · 1 notification", { exact: true })
  ).toHaveCount(0);
  await expect(
    dialog.getByText("All caught up · 1 notification", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("High churn risk detected", { exact: true })
  ).toBeVisible();
});

test("loads older notifications in pages", async ({ page }) => {
  await login(page);

  const bell = page.getByRole("button", { name: /^Notifications/ });

  await expect(bell).toHaveAttribute(
    "aria-label",
    "Notifications, 2 unread"
  );
  await bell.click();

  const dialog = page.getByRole("dialog", { name: "Notifications" });

  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByText("Showing 3 of 3", { exact: true })
  ).toBeVisible();

  const createPage = (start: number, count: number) =>
    Array.from({ length: count }, (_, index) => {
      const number = start + index;
      const timestamp = new Date(
        Date.UTC(2099, 0, 28 - number)
      ).toISOString();

      return {
        id: `paged-notification-${number}`,
        type: "forecast",
        priority: "low",
        title: `Paged notification ${number}`,
        message: `Paged notification body ${number}`,
        read: true,
        relatedDate: null,
        relatedMetric: null,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
    });

  const firstPage = createPage(1, 20);
  const secondPage = createPage(21, 5);
  const requestedOffsets: string[] = [];

  await page.route("**/api/notifications?*", async (route) => {
    const url = new URL(route.request().url());

    if (
      route.request().method() !== "GET" ||
      url.pathname !== "/api/notifications"
    ) {
      await route.continue();
      return;
    }

    const offset = Number(url.searchParams.get("offset") || "0");

    requestedOffsets.push(String(offset));

    const items = offset === 0 ? firstPage : secondPage;

    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        success: true,
        data: {
          notifications: items,
          unreadCount: 2,
          counts: {
            total: 25,
            unread: 2,
            read: 23,
          },
          pagination: {
            total: 25,
            limit: 20,
            offset,
            hasMore: offset === 0,
          },
        },
      }),
    });
  });

  const refreshResponse = waitForNotificationList(
    page,
    (params) => params.get("offset") === "0"
  );

  await dialog
    .getByRole("button", { name: "Refresh notifications" })
    .click();
  await refreshResponse;

  await expect(
    dialog.getByText("Showing 20 of 25", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Paged notification 20", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Load more", exact: true })
  ).toBeVisible();

  const loadMoreResponse = waitForNotificationList(
    page,
    (params) => params.get("offset") === "20"
  );

  await dialog
    .getByRole("button", { name: "Load more", exact: true })
    .click();
  await loadMoreResponse;

  await expect(
    dialog.getByText("Showing 25 of 25", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByText("Paged notification 25", { exact: true })
  ).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Load more", exact: true })
  ).toBeHidden();
  expect(requestedOffsets).toEqual(["0", "20"]);
});
