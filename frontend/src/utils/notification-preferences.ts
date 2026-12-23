export const NOTIFICATION_PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

export type NotificationPageSize =
  (typeof NOTIFICATION_PAGE_SIZE_OPTIONS)[number];

export const DEFAULT_NOTIFICATION_PAGE_SIZE: NotificationPageSize = 20;

export const NOTIFICATION_PAGE_SIZE_STORAGE_KEY =
  "fin-e-scale.notification-page-size";

export const NOTIFICATION_CLEAR_SCOPE_OPTIONS = [
  { value: "all", label: "All read" },
  { value: "30", label: "Older than 30 days" },
  { value: "90", label: "Older than 90 days" },
  { value: "180", label: "Older than 180 days" },
] as const;

export type NotificationClearScope =
  (typeof NOTIFICATION_CLEAR_SCOPE_OPTIONS)[number]["value"];

export const DEFAULT_NOTIFICATION_CLEAR_SCOPE: NotificationClearScope = "all";

export function normalizeNotificationPageSize(
  value: unknown
): NotificationPageSize {
  const parsed =
    typeof value === "string" && value.trim() !== ""
      ? Number(value)
      : value;

  if (
    typeof parsed === "number" &&
    Number.isInteger(parsed) &&
    (NOTIFICATION_PAGE_SIZE_OPTIONS as readonly number[]).includes(parsed)
  ) {
    return parsed as NotificationPageSize;
  }

  return DEFAULT_NOTIFICATION_PAGE_SIZE;
}

export function parseStoredNotificationPageSize(
  value: string | null
): NotificationPageSize {
  if (value === null) {
    return DEFAULT_NOTIFICATION_PAGE_SIZE;
  }

  return normalizeNotificationPageSize(value);
}

export function normalizeNotificationClearScope(
  value: unknown
): NotificationClearScope {
  if (
    typeof value === "string" &&
    NOTIFICATION_CLEAR_SCOPE_OPTIONS.some((option) => option.value === value)
  ) {
    return value as NotificationClearScope;
  }

  return DEFAULT_NOTIFICATION_CLEAR_SCOPE;
}

export function getNotificationRetentionQueryValue(
  scope: NotificationClearScope
): string | null {
  return scope === "all" ? null : scope;
}
