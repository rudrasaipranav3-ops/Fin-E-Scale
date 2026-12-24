/* =========================================================
   THEME PREFERENCE COOKIE

   Delivers the signed-in account's saved color theme before
   the frontend paints its first frame. The value is limited
   to the same allowlist as UserSettings.theme and contains
   no personal or authentication data, so it is intentionally
   readable by the static frontend bootstrap script. It is
   never trusted for authorization; settings still come from
   the authenticated API and database.
========================================================= */

export const THEME_COOKIE_NAME = "theme_preference";

export const THEME_PREFERENCES = ["dark", "light", "system"];

export const DEFAULT_THEME_PREFERENCE = "dark";

export const THEME_COOKIE_MAX_AGE =
  365 * 24 * 60 * 60 * 1000; // 1 year

export function normalizeThemePreference(value) {
  return typeof value === "string" &&
    THEME_PREFERENCES.includes(value)
    ? value
    : DEFAULT_THEME_PREFERENCE;
}

export function getThemeCookieOptions() {
  const isProduction = process.env.NODE_ENV === "production";

  return {
    httpOnly: false,
    secure: isProduction,
    sameSite: "lax",
    maxAge: THEME_COOKIE_MAX_AGE,
    path: "/",
  };
}

export function getClearThemeCookieOptions() {
  const { maxAge, ...options } = getThemeCookieOptions();

  return options;
}

export function setThemeCookie(res, preference) {
  res.cookie(
    THEME_COOKIE_NAME,
    normalizeThemePreference(preference),
    getThemeCookieOptions()
  );
}

export function clearThemeCookie(res) {
  res.clearCookie(
    THEME_COOKIE_NAME,
    getClearThemeCookieOptions()
  );
}
