import { describe, expect, it } from "vitest";

import {
  DEFAULT_NOTIFICATION_CLEAR_SCOPE,
  DEFAULT_NOTIFICATION_PAGE_SIZE,
  NOTIFICATION_CLEAR_SCOPE_OPTIONS,
  NOTIFICATION_PAGE_SIZE_OPTIONS,
  NOTIFICATION_PAGE_SIZE_STORAGE_KEY,
  getNotificationRetentionQueryValue,
  normalizeNotificationClearScope,
  normalizeNotificationPageSize,
  parseStoredNotificationPageSize,
} from "./notification-preferences";

describe("notification page size preferences", () => {
  it("exposes the supported page-size options and default", () => {
    expect(NOTIFICATION_PAGE_SIZE_OPTIONS).toEqual([10, 20, 50, 100]);
    expect(DEFAULT_NOTIFICATION_PAGE_SIZE).toBe(20);
    expect(NOTIFICATION_PAGE_SIZE_STORAGE_KEY).toBe(
      "fin-e-scale.notification-page-size"
    );
  });

  it("normalizes valid numeric and numeric-string page sizes", () => {
    expect(normalizeNotificationPageSize(10)).toBe(10);
    expect(normalizeNotificationPageSize(50)).toBe(50);
    expect(normalizeNotificationPageSize("100")).toBe(100);
    expect(normalizeNotificationPageSize(" 20 ")).toBe(20);
  });

  it("falls back to the default for unsupported or malformed page sizes", () => {
    expect(normalizeNotificationPageSize(15)).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
    expect(normalizeNotificationPageSize("0")).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
    expect(normalizeNotificationPageSize("abc")).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
    expect(normalizeNotificationPageSize(20.5)).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
    expect(normalizeNotificationPageSize(null)).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
    expect(normalizeNotificationPageSize(undefined)).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
  });

  it("parses persisted values and handles missing or corrupt storage values", () => {
    expect(parseStoredNotificationPageSize(null)).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
    expect(parseStoredNotificationPageSize("50")).toBe(50);
    expect(parseStoredNotificationPageSize("corrupt")).toBe(
      DEFAULT_NOTIFICATION_PAGE_SIZE
    );
  });
});

describe("notification clear scope preferences", () => {
  it("exposes safe retention choices with all-read as the default", () => {
    expect(DEFAULT_NOTIFICATION_CLEAR_SCOPE).toBe("all");
    expect(NOTIFICATION_CLEAR_SCOPE_OPTIONS).toEqual([
      { value: "all", label: "All read" },
      { value: "30", label: "Older than 30 days" },
      { value: "90", label: "Older than 90 days" },
      { value: "180", label: "Older than 180 days" },
    ]);
  });

  it("normalizes clear scopes and falls back to all-read", () => {
    expect(normalizeNotificationClearScope("30")).toBe("30");
    expect(normalizeNotificationClearScope("180")).toBe("180");
    expect(normalizeNotificationClearScope("all")).toBe("all");
    expect(normalizeNotificationClearScope("7")).toBe("all");
    expect(normalizeNotificationClearScope(null)).toBe("all");
  });

  it("maps clear scopes to optional retention query values", () => {
    expect(getNotificationRetentionQueryValue("all")).toBeNull();
    expect(getNotificationRetentionQueryValue("30")).toBe("30");
    expect(getNotificationRetentionQueryValue("90")).toBe("90");
    expect(getNotificationRetentionQueryValue("180")).toBe("180");
  });
});
