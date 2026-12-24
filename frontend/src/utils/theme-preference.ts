export const THEME_PREFERENCES = ["dark", "light", "system"] as const;

export type ThemePreference = (typeof THEME_PREFERENCES)[number];

export const RESOLVED_THEMES = ["dark", "light"] as const;

export type Theme = (typeof RESOLVED_THEMES)[number];

export const DEFAULT_THEME_PREFERENCE: ThemePreference = "dark";

export const THEME_COOKIE_NAME = "theme_preference";

export const THEME_COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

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
 * Read the account theme preference cookie issued by the backend.
 * Returns null when the cookie is absent or its value is not allowlisted,
 * allowing callers to fall back to the local cached preference.
 */
export function getThemePreferenceFromCookieString(
  cookieString: string | null | undefined
): ThemePreference | null {
  if (typeof cookieString !== "string" || cookieString.length === 0) {
    return null;
  }

  for (const part of cookieString.split(";")) {
    const separatorIndex = part.indexOf("=");

    if (separatorIndex === -1) {
      continue;
    }

    if (part.slice(0, separatorIndex).trim() !== THEME_COOKIE_NAME) {
      continue;
    }

    let value = part.slice(separatorIndex + 1).trim();

    try {
      value = decodeURIComponent(value);
    } catch {
      return null;
    }

    return (THEME_PREFERENCES as readonly string[]).includes(value)
      ? (value as ThemePreference)
      : null;
  }

  return null;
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
