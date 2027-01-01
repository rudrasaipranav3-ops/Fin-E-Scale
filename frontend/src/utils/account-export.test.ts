import { describe, expect, it } from "vitest";

import {
  ACCOUNT_EXPORT_FALLBACK_FILENAME,
  getAccountExportFilename,
} from "./account-export";

describe("getAccountExportFilename", () => {
  it("reads the quoted attachment filename from the backend header", () => {
    expect(
      getAccountExportFilename(
        'attachment; filename="fin-e-scale-account-export-2026-12-24.json"'
      )
    ).toBe("fin-e-scale-account-export-2026-12-24.json");
  });

  it("reads an unquoted filename", () => {
    expect(
      getAccountExportFilename(
        "attachment; filename=fin-e-scale-account-export-2026-12-24.json"
      )
    ).toBe("fin-e-scale-account-export-2026-12-24.json");
  });

  it("falls back when the header is missing or blank", () => {
    expect(getAccountExportFilename(null)).toBe(
      ACCOUNT_EXPORT_FALLBACK_FILENAME
    );
    expect(getAccountExportFilename(undefined)).toBe(
      ACCOUNT_EXPORT_FALLBACK_FILENAME
    );
    expect(getAccountExportFilename("")).toBe(ACCOUNT_EXPORT_FALLBACK_FILENAME);
    expect(getAccountExportFilename("attachment")).toBe(
      ACCOUNT_EXPORT_FALLBACK_FILENAME
    );
  });

  it("rejects unsafe paths, non-JSON names, and malformed values", () => {
    for (const header of [
      'attachment; filename="../../evil.json"',
      'attachment; filename="../evil.json"',
      'attachment; filename="report.txt"',
      'attachment; filename="account export.json"',
      'attachment; filename=".hidden.json"',
      'attachment; filename="evil.json.evil"',
      'attachment; filename="evil\\path.json"',
    ]) {
      expect(getAccountExportFilename(header)).toBe(
        ACCOUNT_EXPORT_FALLBACK_FILENAME
      );
    }
  });
});
