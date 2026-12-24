// src/app/layout.tsx
import type { Metadata } from "next";
import { Inter } from "next/font/google"; // You can choose a more futuristic font later
import "./globals.css";
import { cn } from "@/lib/utils"; // Import cn for utility classes
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/components/theme/theme-provider";
import {
  THEME_COOKIE_NAME,
  THEME_PREFERENCES,
  THEME_STORAGE_KEY,
} from "@/utils/theme-preference";

const inter = Inter({ subsets: ["latin"] }); // Or a cyberpunk-style font

export const metadata: Metadata = {
  title: "E-Commerce Customer Analytics Platform",
  description: "AI-Driven Business Intelligence for Modern Retail",
  other: {
    "app-release": process.env.NEXT_PUBLIC_RELEASE || "development",
  },
};

/*
 * Applied before first paint so the correct account theme is visible
 * immediately. The backend-issued preference cookie takes precedence over the
 * local cache so first sign-in on a new browser uses the saved account theme
 * without a default-theme flash. Values are limited to the theme allowlist.
 */
const themeScript = `
(function () {
  try {
    var cookieName = ${JSON.stringify(THEME_COOKIE_NAME)};
    var storageKey = ${JSON.stringify(THEME_STORAGE_KEY)};
    var allowed = ${JSON.stringify(THEME_PREFERENCES)};
    var stored = null;
    var cookies = document.cookie ? document.cookie.split(";") : [];
    for (var index = 0; index < cookies.length; index += 1) {
      var part = cookies[index].trim();
      if (part.indexOf(cookieName + "=") === 0) {
        try {
          stored = decodeURIComponent(part.slice(cookieName.length + 1));
        } catch (error) {
          stored = null;
        }
        break;
      }
    }
    if (allowed.indexOf(stored) === -1) {
      try {
        stored = localStorage.getItem(storageKey);
      } catch (error) {
        stored = null;
      }
    }
    var prefersDark = true;
    if (stored === "system" && typeof window.matchMedia === "function") {
      prefersDark = window.matchMedia("(prefers-color-scheme: dark)").matches;
    }
    var theme =
      stored === "light"
        ? "light"
        : stored === "system"
          ? prefersDark
            ? "dark"
            : "light"
          : "dark";
    var root = document.documentElement;
    root.classList.toggle("dark", theme === "dark");
    root.style.colorScheme = theme;
  } catch (error) {
    var root = document.documentElement;
    root.classList.add("dark");
    root.style.colorScheme = "dark";
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body
        className={cn(
          "min-h-screen bg-background font-sans antialiased",
          inter.className
        )}
      >
        <ThemeProvider>
          <ToastProvider>{children}</ToastProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
