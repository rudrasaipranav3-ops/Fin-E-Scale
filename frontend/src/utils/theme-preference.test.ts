import { describe, expect, it } from "vitest";

import {
  DEFAULT_THEME_PREFERENCE,
  RESOLVED_THEMES,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
  getThemePreferenceFromSettings,
  normalizeThemePreference,
  resolveThemePreference,
} from "./theme-preference";

describe("theme preference defaults", () => {
  it("matches the backend theme allowlist and default", () => {
    expect(THEME_PREFERENCES).toEqual(["dark", "light", "system"]);
    expect(RESOLVED_THEMES).toEqual(["dark", "light"]);
    expect(DEFAULT_THEME_PREFERENCE).toBe("dark");
    expect(THEME_STORAGE_KEY).toBe("theme");
  });
});

describe("normalizeThemePreference", () => {
  it("keeps valid dark, light, and system values", () => {
    expect(normalizeThemePreference("dark")).toBe("dark");
    expect(normalizeThemePreference("light")).toBe("light");
    expect(normalizeThemePreference("system")).toBe("system");
  });

  it("falls back to dark for missing or invalid values", () => {
    expect(normalizeThemePreference(undefined)).toBe("dark");
    expect(normalizeThemePreference(null)).toBe("dark");
    expect(normalizeThemePreference("auto")).toBe("dark");
    expect(normalizeThemePreference("LIGHT")).toBe("dark");
    expect(normalizeThemePreference(1)).toBe("dark");
    expect(normalizeThemePreference({ theme: "light" })).toBe("dark");
  });

  it("supports an explicit fallback", () => {
    expect(normalizeThemePreference("invalid", "system")).toBe("system");
  });
});

describe("resolveThemePreference", () => {
  it("keeps explicit dark and light preferences", () => {
    expect(resolveThemePreference("dark", false)).toBe("dark");
    expect(resolveThemePreference("dark", true)).toBe("dark");
    expect(resolveThemePreference("light", false)).toBe("light");
    expect(resolveThemePreference("light", true)).toBe("light");
  });

  it("follows the system color scheme for the system preference", () => {
    expect(resolveThemePreference("system", true)).toBe("dark");
    expect(resolveThemePreference("system", false)).toBe("light");
  });
});

describe("getThemePreferenceFromSettings", () => {
  it("reads saved settings values", () => {
    expect(getThemePreferenceFromSettings({ theme: "dark" })).toBe("dark");
    expect(getThemePreferenceFromSettings({ theme: "light" })).toBe("light");
    expect(getThemePreferenceFromSettings({ theme: "system" })).toBe("system");
  });

  it("falls back to dark for non-objects and invalid values", () => {
    expect(getThemePreferenceFromSettings(null)).toBe("dark");
    expect(getThemePreferenceFromSettings("light")).toBe("dark");
    expect(getThemePreferenceFromSettings({})).toBe("dark");
    expect(getThemePreferenceFromSettings({ theme: "auto" })).toBe("dark");
  });
});
