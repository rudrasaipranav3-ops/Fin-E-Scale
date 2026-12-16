import { expect, test } from "@playwright/test";

import type { Theme } from "./support/axe";
import {
  expectVisualSnapshot,
  prepareVisualPage,
} from "./support/visual";

const PUBLIC_ROUTES = [
  { path: "/", name: "landing" },
  { path: "/auth", name: "auth" },
  { path: "/explore", name: "explore" },
] as const;

const THEMES: Theme[] = ["dark", "light"];

test.use({ viewport: { width: 1440, height: 900 } });

for (const theme of THEMES) {
  test.describe(`visual regression — ${theme} theme`, () => {
    for (const route of PUBLIC_ROUTES) {
      test(`${route.name} page matches the committed snapshot`, async ({
        page,
      }) => {
        await prepareVisualPage(page, theme, route.path);
        await expect(
          page.locator("html")
        ).toHaveClass(theme === "dark" ? /dark/ : /^(?!.*dark)/);

        await expectVisualSnapshot(
          page,
          `${route.name}-${theme}.png`
        );
      });
    }
  });
}
