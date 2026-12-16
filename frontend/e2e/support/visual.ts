import { expect, type Page } from "@playwright/test";

import {
  setThemePreference,
  waitForVisualStability,
  type Theme,
} from "./axe";

/**
 * Normalize rendering for screenshots: hide platform scrollbars, disable
 * smooth scrolling, and hide the Next.js dev-tools indicator that only exists
 * in development mode.
 */
export async function applyVisualStyles(page: Page) {
  await page.addStyleTag({
    content: `
      html {
        scroll-behavior: auto !important;
        scrollbar-width: none !important;
      }
      html::-webkit-scrollbar {
        display: none !important;
      }
      nextjs-portal {
        display: none !important;
      }
      canvas {
        visibility: hidden !important;
      }
    `,
  });
}

/** Open a public route with a deterministic theme and motion preference. */
export async function prepareVisualPage(
  page: Page,
  theme: Theme,
  path: string
) {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await setThemePreference(page, theme);
  await page.goto(path);
  await applyVisualStyles(page);
}

/**
 * Capture a full-page snapshot. Animations are disabled, the animated neon
 * canvas is hidden via applyVisualStyles, keyboard focus outlines are cleared,
 * and fonts/network are allowed to settle first so snapshots only change when
 * the UI changes.
 */
export async function expectVisualSnapshot(
  page: Page,
  name: string,
  options: { fullPage?: boolean } = {}
) {
  await waitForVisualStability(page);
  await page.evaluate(() => {
    const active = document.activeElement;
    if (active instanceof HTMLElement) {
      active.blur();
    }
  });

  await expect(page).toHaveScreenshot(name, {
    fullPage: options.fullPage ?? true,
    animations: "disabled",
    caret: "hide",
    maxDiffPixelRatio: 0.01,
  });
}
