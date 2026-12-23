// src/app/layout.tsx
import type { Metadata } from "next";
import { Inter } from "next/font/google"; // You can choose a more futuristic font later
import "./globals.css";
import { cn } from "@/lib/utils"; // Import cn for utility classes
import { ToastProvider } from "@/components/ui/toast";
import { ThemeProvider } from "@/components/theme/theme-provider";

const inter = Inter({ subsets: ["latin"] }); // Or a cyberpunk-style font

export const metadata: Metadata = {
  title: "E-Commerce Customer Analytics Platform",
  description: "AI-Driven Business Intelligence for Modern Retail",
  other: {
    "app-release": process.env.NEXT_PUBLIC_RELEASE || "development",
  },
};

/*
 * Applied before first paint so the correct theme is visible immediately.
 * Defaults to dark to preserve the original product look.
 */
const themeScript = `
(function () {
  try {
    var stored = localStorage.getItem("theme");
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
    document.documentElement.classList.add("dark");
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
