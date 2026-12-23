export const THEME_OPTIONS = ["dark", "light"] as const;

export type Theme = (typeof THEME_OPTIONS)[number];

export const DEFAULT_THEME: Theme = "dark";

export const THEME_STORAGE_KEY = "theme";

export function normalizeTheme(
  value: unknown,
  fallback: Theme = DEFAULT_THEME
): Theme {
  return typeof value === "string" &&
    (THEME_OPTIONS as readonly string[]).includes(value)
    ? (value as Theme)
    : fallback;
}

/**
 * Read the theme from a settings API payload and fall back to dark for
 * missing or invalid values, matching the backend default.
 */
export function getThemeFromSettings(value: unknown): Theme {
  const source =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};

  return normalizeTheme(source.theme);
}
