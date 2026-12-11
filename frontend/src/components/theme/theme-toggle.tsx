"use client";

import { Moon, Sun } from "lucide-react";

import { cn } from "@/lib/utils";
import { useTheme } from "./theme-provider";

export function ThemeToggle({ className }: { className?: string }) {
  const { toggleTheme } = useTheme();

  return (
    <button
      type="button"
      onClick={toggleTheme}
      aria-label="Toggle color theme"
      title="Toggle color theme"
      className={cn(
        "group relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-border bg-muted text-muted-foreground transition hover:border-violet-500/30 hover:bg-violet-500/10 hover:text-foreground dark:border-white/10 dark:bg-white/5 dark:hover:text-white",
        className
      )}
    >
      <Sun className="h-5 w-5 transition-transform group-hover:rotate-12 dark:hidden" />
      <Moon className="hidden h-5 w-5 transition-transform group-hover:-rotate-12 dark:block" />
    </button>
  );
}
