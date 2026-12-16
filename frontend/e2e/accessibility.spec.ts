import { expect, test } from "@playwright/test";

import {
  expectNoSeriousAccessibilityViolations,
  setThemePreference,
  waitForVisualStability,
  type Theme,
} from "./support/axe";

const PUBLIC_ROUTES = [
  { path: "/", name: "landing page" },
  { path: "/auth", name: "authentication page" },
  { path: "/explore", name: "explore page" },
] as const;

const THEMES: Theme[] = ["dark", "light"];

for (const theme of THEMES) {
  test.describe(`accessibility — ${theme} theme`, () => {
    for (const route of PUBLIC_ROUTES) {
      test(`${route.name} has no serious or critical axe violations`, async ({
        page,
      }) => {
        await setThemePreference(page, theme);
        await page.goto(route.path);
        await waitForVisualStability(page);

        await expect(
          page.locator("html")
        ).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark)/);

        await expectNoSeriousAccessibilityViolations(page);
      });
    }

    test(`auth signup mode has no serious or critical axe violations`, async ({
      page,
    }) => {
      await setThemePreference(page, theme);
      await page.goto("/auth");
      await waitForVisualStability(page);

      await page.getByRole("button", { name: "Sign up" }).click();
      await expect(page.locator("form")).toBeVisible();
      await waitForVisualStability(page);

      await expectNoSeriousAccessibilityViolations(page);
    });
  });
}
