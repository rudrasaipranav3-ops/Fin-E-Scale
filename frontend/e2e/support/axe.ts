import AxeBuilder from "@axe-core/playwright";
import { expect, type Page } from "@playwright/test";

export type Theme = "light" | "dark";
export type ThemePreference = Theme | "system";

/**
 * Seed the theme preference before any app code runs so the pre-paint theme
 * script in the root layout picks it up (no flash, no reload required).
 */
export async function setThemePreference(
  page: Page,
  theme: ThemePreference
) {
  await page.addInitScript((value) => {
    window.localStorage.setItem("theme", value);
  }, theme);
}

/** Wait for fonts, network activity, and entrance animations to settle. */
export async function waitForVisualStability(page: Page) {
  await page.waitForLoadState("networkidle");
  await page.evaluate(async () => {
    await document.fonts.ready;
  });
  await page.waitForTimeout(1200);
}

export type AccessibilityViolationSummary = {
  id: string;
  impact: string | null | undefined;
  help: string;
  nodes: {
    target: string;
    failureSummary: string | undefined;
  }[];
};

/**
 * Run axe-core against the current page and fail only on critical or serious
 * violations. Moderate/minor findings are still visible in the full report if
 * someone runs axe directly, but do not block CI.
 */
export async function expectNoSeriousAccessibilityViolations(
  page: Page
): Promise<void> {
  const results = await new AxeBuilder({ page }).analyze();

  const violations: AccessibilityViolationSummary[] = results.violations
    .filter(
      (violation) =>
        violation.impact === "critical" || violation.impact === "serious"
    )
    .map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      help: violation.help,
      nodes: violation.nodes.map((node) => ({
        target: node.target.join(" "),
        failureSummary: node.failureSummary,
      })),
    }));

  expect(
    violations,
    `Serious/critical accessibility violations:\n${JSON.stringify(
      violations,
      null,
      2
    )}`
  ).toEqual([]);
}
