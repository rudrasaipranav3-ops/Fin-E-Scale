import { describe, expect, it } from "vitest";

import {
  DEFAULT_THEME,
  THEME_OPTIONS,
  THEME_STORAGE_KEY,
  getThemeFromSettings,
  normalizeTheme,
} from "./theme-preference";

describe("theme preference defaults", () => {
  it("matches the backend theme allowlist and default", () => {
    expect(THEME_OPTIONS).toEqual(["dark", "light"]);
    expect(DEFAULT_THEME).toBe("dark");
    expect(THEME_STORAGE_KEY).toBe("theme");
  });
});

describe("normalizeTheme", () => {
  it("keeps valid dark and light values", () => {
    expect(normalizeTheme("dark")).toBe("dark");
    expect(normalizeTheme("light")).toBe("light");
  });

  it("falls back to dark for missing or invalid values", () => {
    expect(normalizeTheme(undefined)).toBe("dark");
    expect(normalizeTheme(null)).toBe("dark");
    expect(normalizeTheme("system")).toBe("dark");
    expect(normalizeTheme("LIGHT")).toBe("dark");
    expect(normalizeTheme(1)).toBe("dark");
    expect(normalizeTheme({ theme: "light" })).toBe("dark");
  });

  it("supports an explicit fallback", () => {
    expect(normalizeTheme("invalid", "light")).toBe("light");
  });
});

describe("getThemeFromSettings", () => {
  it("reads saved settings values", () => {
    expect(getThemeFromSettings({ theme: "light" })).toBe("light");
    expect(getThemeFromSettings({ theme: "dark" })).toBe("dark");
  });

  it("falls back to dark for non-objects and invalid values", () => {
    expect(getThemeFromSettings(null)).toBe("dark");
    expect(getThemeFromSettings("light")).toBe("dark");
    expect(getThemeFromSettings({})).toBe("dark");
    expect(getThemeFromSettings({ theme: "system" })).toBe("dark");
  });
});
