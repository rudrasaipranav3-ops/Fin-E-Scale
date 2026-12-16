import { expect, test, type Locator, type Page } from "@playwright/test";

import { resetE2EData } from "./support/seed";

const EMAIL = "e2e@fin-e-scale.test";
const PASSWORD = "E2ePassword!2345";

test.beforeAll(() => {
  resetE2EData();
});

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

async function tabUntilFocused(
  page: Page,
  locator: Locator,
  maxPresses = 50
) {
  for (let index = 0; index < maxPresses; index += 1) {
    await page.keyboard.press("Tab");

    const isFocused = await locator.evaluate(
      (element) => element === document.activeElement
    );

    if (isFocused) {
      return;
    }
  }

  throw new Error(`Unable to reach element via Tab within ${maxPresses} presses`);
}

function searchTrigger(page: Page) {
  return page.getByRole("button", { name: /Search dashboard/ });
}

test("command palette supports keyboard navigation, focus trap, and focus restore", async ({
  page,
}) => {
  await login(page);

  const trigger = searchTrigger(page);

  await tabUntilFocused(page, trigger);
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Enter");

  const palette = page.getByRole("dialog", { name: "Command palette" });
  const search = palette.getByRole("textbox", { name: "Search" });

  await expect(palette).toBeVisible();
  await expect(search).toBeFocused();

  // Arrow keys move the active option.
  await expect(palette.locator('[aria-current="true"]')).toContainText(
    "Overview"
  );
  await page.keyboard.press("ArrowDown");
  await expect(palette.locator('[aria-current="true"]')).toContainText(
    "Customer Segmentation"
  );
  await page.keyboard.press("ArrowUp");
  await expect(palette.locator('[aria-current="true"]')).toContainText(
    "Overview"
  );

  // Shift+Tab from the first focusable wraps to the last option; Tab wraps back.
  await page.keyboard.press("Shift+Tab");
  await expect(
    palette.evaluate((dialog) => dialog.contains(document.activeElement))
  ).resolves.toBe(true);
  await expect(search).not.toBeFocused();

  await page.keyboard.press("Tab");
  await expect(search).toBeFocused();

  // Escape closes the dialog and restores focus to the trigger.
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await expect(trigger).toBeFocused();

  // The global Ctrl+K shortcut opens the palette from anywhere and Escape
  // restores focus to the element that was focused before opening.
  await page.keyboard.press("Control+k");
  await expect(palette).toBeVisible();
  await expect(search).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(palette).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("customer drawer traps focus and restores focus when closed", async ({
  page,
}) => {
  await login(page);

  const trigger = searchTrigger(page);

  await tabUntilFocused(page, trigger);
  await expect(trigger).toBeFocused();

  await page.keyboard.press("Control+k");

  const palette = page.getByRole("dialog", { name: "Command palette" });
  const search = palette.getByRole("textbox", { name: "Search" });

  await expect(search).toBeFocused();
  await page.keyboard.type("Alice");

  const aliceOption = palette.getByRole("button", { name: /Alice Johnson/ });

  await expect(aliceOption).toBeVisible();
  await page.keyboard.press("Enter");

  const drawer = page.getByRole("dialog", { name: "Alice Johnson" });
  const close = drawer.getByRole("button", { name: "Close", exact: true });

  await expect(drawer).toBeVisible();
  await expect(
    drawer.getByText("ORD-E2E-1001", { exact: true })
  ).toBeVisible();
  await expect(close).toBeFocused();

  // Tab and Shift+Tab never leave the open drawer.
  await page.keyboard.press("Shift+Tab");
  await expect(
    drawer.evaluate((element) => element.contains(document.activeElement))
  ).resolves.toBe(true);

  await page.keyboard.press("Tab");
  await expect(
    drawer.evaluate((element) => element.contains(document.activeElement))
  ).resolves.toBe(true);

  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
});

test("dashboard sections can be navigated entirely with Tab and Enter", async ({
  page,
}) => {
  await login(page);

  const sidebar = page.locator("aside nav");

  // The active section is exposed with aria-current.
  await expect(
    sidebar.getByRole("button", { name: "Overview", exact: true })
  ).toHaveAttribute("aria-current", "page");

  const segmentation = sidebar.getByRole("button", {
    name: "Customer Segmentation",
    exact: true,
  });

  await tabUntilFocused(page, segmentation);
  await expect(segmentation).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/tab=segmentation/);
  await expect(segmentation).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { level: 2, name: "Customer Segmentation" })
  ).toBeVisible();

  const forecasting = sidebar.getByRole("button", {
    name: "Sales Forecasting",
    exact: true,
  });

  // Continue tabbing forward from the active section.
  await tabUntilFocused(page, forecasting, 10);
  await expect(forecasting).toBeFocused();

  await page.keyboard.press("Enter");

  await expect(page).toHaveURL(/tab=forecasting/);
  await expect(forecasting).toHaveAttribute("aria-current", "page");
  await expect(
    page.getByRole("heading", { level: 2, name: "Sales Forecasting" })
  ).toBeVisible();
});
