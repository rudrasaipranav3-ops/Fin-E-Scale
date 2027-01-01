"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import {
  DEFAULT_THEME_PREFERENCE,
  THEME_COOKIE_MAX_AGE_SECONDS,
  THEME_COOKIE_NAME,
  THEME_STORAGE_KEY,
  getThemePreferenceFromCookieString,
  normalizeThemePreference,
  resolveThemePreference,
  type Theme,
  type ThemePreference,
} from "@/utils/theme-preference";

export type { Theme, ThemePreference } from "@/utils/theme-preference";

type ThemeContextValue = {
  theme: Theme;
  setTheme: (preference: ThemePreference) => void;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function getSystemPrefersDark() {
  if (
    typeof window === "undefined" ||
    typeof window.matchMedia !== "function"
  ) {
    // Preserve the original dark look when the OS preference is unavailable.
    return true;
  }

  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

function persistLocalPreference(preference: ThemePreference) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, preference);
  } catch {
    // Storage can be unavailable in private/incognito contexts.
  }
}

function persistThemeCookie(preference: ThemePreference) {
  if (typeof document === "undefined" || typeof window === "undefined") {
    return;
  }

  try {
    const secure =
      window.location.protocol === "https:" ? "; Secure" : "";

    document.cookie = `${THEME_COOKIE_NAME}=${encodeURIComponent(
      preference
    )}; Path=/; Max-Age=${THEME_COOKIE_MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
  } catch {
    // Cookies can be unavailable in restricted contexts.
  }
}

function persistPreference(preference: ThemePreference) {
  persistLocalPreference(preference);
  persistThemeCookie(preference);
}

function readInitialPreference(): ThemePreference {
  if (typeof window === "undefined") return DEFAULT_THEME_PREFERENCE;

  try {
    const cookiePreference = getThemePreferenceFromCookieString(
      document.cookie
    );

    if (cookiePreference) {
      return cookiePreference;
    }
  } catch {
    // Fall through to localStorage when document.cookie is unavailable.
  }

  try {
    return normalizeThemePreference(
      window.localStorage.getItem(THEME_STORAGE_KEY)
    );
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  /*
   * The inline script in the root layout resolves the stored preference
   * (including "system") and sets the class before paint. Reading both values
   * back here keeps the first client render in sync without an extra effect.
   */
  const [preference, setPreferenceState] =
    useState<ThemePreference>(readInitialPreference);
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.classList.contains("dark")
      ? "dark"
      : "light";
  });

  const setTheme = useCallback((next: ThemePreference) => {
    const normalized = normalizeThemePreference(next);
    const resolved = resolveThemePreference(
      normalized,
      getSystemPrefersDark()
    );

    setPreferenceState(normalized);
    setThemeState(resolved);
    applyTheme(resolved);
    persistPreference(normalized);
  }, []);

  const toggleTheme = useCallback(() => {
    setTheme(theme === "dark" ? "light" : "dark");
  }, [setTheme, theme]);

  /*
   * Keep other open tabs in sync when the local preference changes. Account
   * preferences loaded after sign-in also update localStorage, so this covers
   * both header toggles and settings synchronization.
   */
  useEffect(() => {
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== THEME_STORAGE_KEY) return;

      const nextPreference = normalizeThemePreference(event.newValue);
      const nextTheme = resolveThemePreference(
        nextPreference,
        getSystemPrefersDark()
      );

      setPreferenceState(nextPreference);
      setThemeState(nextTheme);
      applyTheme(nextTheme);
    };

    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

  /*
   * When the account follows the device, react to live OS color-scheme
   * changes without rewriting the saved "system" preference.
   */
  useEffect(() => {
    if (
      preference !== "system" ||
      typeof window.matchMedia !== "function"
    ) {
      return;
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const applySystemTheme = (prefersDark: boolean) => {
      const nextTheme = resolveThemePreference("system", prefersDark);

      setThemeState(nextTheme);
      applyTheme(nextTheme);
    };

    // Reconcile with the current OS scheme in case it changed before hydration
    // attached this listener.
    applySystemTheme(mediaQuery.matches);

    const handleChange = (event: MediaQueryListEvent) => {
      applySystemTheme(event.matches);
    };

    mediaQuery.addEventListener("change", handleChange);

    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, [preference]);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);

  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider");
  }

  return context;
}
