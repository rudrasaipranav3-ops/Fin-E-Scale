export type CsvColumn = {
  key: string;
  label: string;
};

type CsvValue = unknown;

function stringifyValue(value: CsvValue): string {
  if (value === null || value === undefined) {
    return "";
  }

  if (value instanceof Date) {
    return value.toISOString();
  }

  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }

  return String(value);
}

function escapeCell(value: CsvValue): string {
  const text = stringifyValue(value);

  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

/**
 * Convert an array of flat objects into RFC 4180 compatible CSV.
 */
export function toCsv(
  rows: Record<string, CsvValue>[],
  columns?: CsvColumn[]
): string {
  if (!Array.isArray(rows) || rows.length === 0) {
    return "";
  }

  const resolvedColumns: CsvColumn[] =
    columns && columns.length > 0
      ? columns
      : Object.keys(rows[0]).map((key) => ({ key, label: key }));

  const header = resolvedColumns
    .map((column) => escapeCell(column.label))
    .join(",");

  const body = rows.map((row) =>
    resolvedColumns
      .map((column) => escapeCell(row[column.key]))
      .join(",")
  );

  return [header, ...body].join("\r\n");
}

export function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");

  return cleaned || "export";
}

/**
 * Trigger a browser download for a CSV payload.
 * Returns false when there is nothing to export.
 */
export function downloadCsv(
  filename: string,
  rows: Record<string, CsvValue>[],
  columns?: CsvColumn[]
): boolean {
  const csv = toCsv(rows, columns);

  if (!csv) {
    return false;
  }

  const blob = new Blob([`\uFEFF${csv}`], {
    type: "text/csv;charset=utf-8;",
  });

  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `${sanitizeFilename(filename)}.csv`;
  link.style.display = "none";

  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  window.setTimeout(() => URL.revokeObjectURL(url), 1000);

  return true;
}

/**
 * Copy text to the clipboard, with a legacy fallback for
 * non-secure contexts (e.g. plain HTTP on a LAN address).
 */
export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Fall through to the legacy approach.
  }

  try {
    const textarea = document.createElement("textarea");

    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";

    document.body.appendChild(textarea);
    textarea.select();

    const copied = document.execCommand("copy");

    document.body.removeChild(textarea);

    return copied;
  } catch {
    return false;
  }
}

/**
 * Open the browser print dialog. Combined with the print
 * styles in globals.css this doubles as "Save as PDF".
 */
export function printPage(): void {
  window.print();
}
