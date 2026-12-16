"use client";

import { useEffect, useRef, useState } from "react";

import {
  ChevronDown,
  FileSpreadsheet,
  Link2,
  Loader2,
  Printer,
} from "lucide-react";

import { useToast } from "@/components/ui/toast";
import {
  copyToClipboard,
  downloadCsv,
  printPage,
  type CsvColumn,
} from "@/lib/export";

type ExportMenuProps = {
  filename: string;
  rows: Record<string, unknown>[];
  columns?: CsvColumn[];
  disabled?: boolean;
  className?: string;
};

export function ExportMenu({
  filename,
  rows,
  columns,
  disabled = false,
  className = "",
}: ExportMenuProps) {
  const { success, error } = useToast();

  const [open, setOpen] = useState(false);
  const [copying, setCopying] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOpen(false);
      }
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);

    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function handleCsv() {
    const exported = downloadCsv(filename, rows, columns);

    if (exported) {
      success(
        "CSV exported",
        `${rows.length} row${rows.length === 1 ? "" : "s"} saved.`
      );
    } else {
      error("Nothing to export", "There are no rows in this view yet.");
    }

    setOpen(false);
  }

  function handlePrint() {
    setOpen(false);
    window.setTimeout(() => printPage(), 50);
  }

  async function handleShare() {
    setCopying(true);

    const copied = await copyToClipboard(window.location.href);

    setCopying(false);
    setOpen(false);

    if (copied) {
      success("Link copied", "Share this view with your team.");
    } else {
      error(
        "Could not copy link",
        "Copy the address bar URL manually instead."
      );
    }
  }

  return (
    <div
      ref={containerRef}
      className={`no-print relative inline-flex ${className}`}
    >
      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen((current) => !current)}
        aria-haspopup="menu"
        aria-expanded={open}
        className="inline-flex h-9 items-center gap-2 rounded-lg border border-border dark:border-white/10 bg-muted dark:bg-white/5 px-3 text-xs font-medium text-foreground/80 transition hover:border-violet-500/30 hover:bg-violet-500/10 hover:text-foreground dark:hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
      >
        Export
        <ChevronDown
          className={`h-3.5 w-3.5 transition ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Export options"
          className="absolute right-0 top-full z-40 mt-2 w-56 overflow-hidden rounded-xl border border-border dark:border-white/10 bg-card p-1.5 shadow-2xl shadow-black/50"
        >
          <button
            type="button"
            role="menuitem"
            onClick={handleCsv}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground/80 transition hover:bg-muted dark:hover:bg-white/5 hover:text-foreground dark:hover:text-white"
          >
            <FileSpreadsheet className="h-4 w-4 text-green-800 dark:text-green-400" />
            Export CSV
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={handlePrint}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground/80 transition hover:bg-muted dark:hover:bg-white/5 hover:text-foreground dark:hover:text-white"
          >
            <Printer className="h-4 w-4 text-violet-600 dark:text-violet-400" />
            Print / Save as PDF
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => void handleShare()}
            disabled={copying}
            className="flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-sm text-foreground/80 transition hover:bg-muted dark:hover:bg-white/5 hover:text-foreground dark:hover:text-white disabled:opacity-60"
          >
            {copying ? (
              <Loader2 className="h-4 w-4 animate-spin text-cyan-800 dark:text-cyan-400" />
            ) : (
              <Link2 className="h-4 w-4 text-cyan-800 dark:text-cyan-400" />
            )}
            Copy share link
          </button>
        </div>
      )}
    </div>
  );
}

export default ExportMenu;
