export const THEME_PREFERENCES = ["dark", "light", "system"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export const RESOLVED_THEMES = ["dark", "light"] as const;

export type Theme = (typeof RESOLVED_THEMES)[number];

export const DEFAULT_THEME_PREFERENCE: ThemePreference = "dark";

export const THEME_STORAGE_KEY = "theme";

export function normalizeThemePreference(
  value: unknown,
  fallback: ThemePreference = DEFAULT_THEME_PREFERENCE
): ThemePreference {
  return typeof value === "string" &&
    (THEME_PREFERENCES as readonly string[]).includes(value)
    ? (value as ThemePreference)
    : fallback;
}

export function resolveThemePreference(
  preference: ThemePreference,
  systemPrefersDark: boolean
): Theme {
  if (preference === "system") {
    return systemPrefersDark ? "dark" : "light";
  }

  return preference;
}

/**
 * Read the theme preference from a settings API payload and fall back to
 * dark for missing or invalid values, matching the backend default.
 */
export function getThemePreferenceFromSettings(value: unknown): ThemePreference {
  const source =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};

  return normalizeThemePreference(source.theme);
}
