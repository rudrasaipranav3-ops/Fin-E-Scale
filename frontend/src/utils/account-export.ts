export const ACCOUNT_EXPORT_FALLBACK_FILENAME =
  "fin-e-scale-account-export.json";

const SAFE_JSON_FILENAME = /^[A-Za-z0-9][A-Za-z0-9._-]*\.json$/i;

/*
 * Read the server-provided filename from a Content-Disposition header. Only
 * plain .json basenames are accepted so unexpected header values can never
 * escape the browser's normal download naming.
 */
export function getAccountExportFilename(
  contentDisposition: string | null | undefined
): string {
  if (typeof contentDisposition !== "string" || !contentDisposition) {
    return ACCOUNT_EXPORT_FALLBACK_FILENAME;
  }

  const quotedMatch = /(?:^|;)\s*filename="([^"]+)"/i.exec(contentDisposition);
  const plainMatch = quotedMatch
    ? null
    : /(?:^|;)\s*filename=([^;\s]+)/i.exec(contentDisposition);

  const candidate = (quotedMatch?.[1] ?? plainMatch?.[1] ?? "").trim();

  if (!SAFE_JSON_FILENAME.test(candidate)) {
    return ACCOUNT_EXPORT_FALLBACK_FILENAME;
  }

  return candidate;
}
