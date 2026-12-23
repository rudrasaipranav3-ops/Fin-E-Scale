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
  THEME_STORAGE_KEY,
  normalizeTheme,
  type Theme,
} from "@/utils/theme-preference";

export type { Theme } from "@/utils/theme-preference";

type ThemeContextValue = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function applyTheme(theme: Theme) {
  if (typeof document === "undefined") return;

  const root = document.documentElement;
  root.classList.toggle("dark", theme === "dark");
  root.style.colorScheme = theme;
}

function persistLocalTheme(theme: Theme) {
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch {
    // Storage can be unavailable in private/incognito contexts.
  }
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  /*
   * The inline script in the root layout sets the class before paint.
   * Reading it back here keeps the first client render in sync without an
   * effect, which would otherwise cause a flash or a cascading render.
   */
  const [theme, setThemeState] = useState<Theme>(() => {
    if (typeof document === "undefined") return "dark";
    return document.documentElement.classList.contains("dark")
      ? "dark"
      : "light";
  });

  const setTheme = useCallback((next: Theme) => {
    const normalized = normalizeTheme(next);

    setThemeState(normalized);
    applyTheme(normalized);
    persistLocalTheme(normalized);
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

      const nextTheme = normalizeTheme(event.newValue);

      setThemeState(nextTheme);
      applyTheme(nextTheme);
    };

    window.addEventListener("storage", handleStorage);

    return () => {
      window.removeEventListener("storage", handleStorage);
    };
  }, []);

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
