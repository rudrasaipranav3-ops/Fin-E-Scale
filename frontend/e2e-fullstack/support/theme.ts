import {
  expect,
  type BrowserContext,
  type Page,
} from "@playwright/test";

import { THEME_COOKIE_NAME } from "../../src/utils/theme-preference";
import type { Theme } from "../../e2e/support/axe";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  "http://localhost:5001";

/**
 * Set the signed-in fixture account's saved theme through the real settings
 * endpoint. Full-stack tests call this after login so the server preference
 * matches the theme being tested.
 */
export async function setAccountThemePreference(
  page: Page,
  theme: Theme
) {
  const response = await page.request.patch(`${API_URL}/api/settings`, {
    data: { theme },
    headers: {
      Accept: "application/json",
    },
  });

  expect(
    response.ok(),
    `Expected theme PATCH to succeed, got ${response.status()}`
  ).toBe(true);
}

/** Read the backend-issued theme preference cookie from a browser context. */
export async function getThemePreferenceCookie(context: BrowserContext) {
  const cookies = await context.cookies();

  return (
    cookies.find((cookie) => cookie.name === THEME_COOKIE_NAME) ?? null
  );
}
