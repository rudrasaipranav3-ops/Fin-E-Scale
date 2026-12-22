export const FORECAST_HORIZON_OPTIONS = [7, 14, 30, 60, 90] as const;

export type ForecastHorizon = (typeof FORECAST_HORIZON_OPTIONS)[number];

export const DEFAULT_DATE_RANGE_OPTIONS = [
  "7d",
  "30d",
  "90d",
  "180d",
] as const;

export type DefaultDateRange = (typeof DEFAULT_DATE_RANGE_OPTIONS)[number];

export const DASHBOARD_DENSITY_OPTIONS = [
  "comfortable",
  "compact",
] as const;

export type DashboardDensity = (typeof DASHBOARD_DENSITY_OPTIONS)[number];

export type HistoryFilter = "7" | "30" | "90" | "180" | "all";

export type DashboardPreferences = {
  defaultForecastHorizon: ForecastHorizon;
  defaultDateRange: DefaultDateRange;
  dashboardDensity: DashboardDensity;
};

export const DEFAULT_DASHBOARD_PREFERENCES: DashboardPreferences = {
  defaultForecastHorizon: 30,
  defaultDateRange: "30d",
  dashboardDensity: "comfortable",
};

export const HISTORY_FILTER_OPTIONS: ReadonlyArray<{
  value: HistoryFilter;
  label: string;
}> = [
  { value: "7", label: "Last 7 Days" },
  { value: "30", label: "Last 30 Days" },
  { value: "90", label: "Last 90 Days" },
  { value: "180", label: "Last 180 Days" },
  { value: "all", label: "All History" },
];

const HISTORY_FILTER_BY_DATE_RANGE: Record<DefaultDateRange, HistoryFilter> = {
  "7d": "7",
  "30d": "30",
  "90d": "90",
  "180d": "180",
};

export function getHistoryFilterForDateRange(
  value: DefaultDateRange
): HistoryFilter {
  return HISTORY_FILTER_BY_DATE_RANGE[value] ?? "all";
}

function normalizeHorizon(value: unknown): ForecastHorizon {
  const parsed =
    typeof value === "string" && value.trim() !== ""
      ? Number(value)
      : value;

  if (
    typeof parsed === "number" &&
    Number.isInteger(parsed) &&
    (FORECAST_HORIZON_OPTIONS as readonly number[]).includes(parsed)
  ) {
    return parsed as ForecastHorizon;
  }

  return DEFAULT_DASHBOARD_PREFERENCES.defaultForecastHorizon;
}

function normalizeDateRange(value: unknown): DefaultDateRange {
  if (
    typeof value === "string" &&
    (DEFAULT_DATE_RANGE_OPTIONS as readonly string[]).includes(value)
  ) {
    return value as DefaultDateRange;
  }

  return DEFAULT_DASHBOARD_PREFERENCES.defaultDateRange;
}

function normalizeDensity(value: unknown): DashboardDensity {
  if (
    typeof value === "string" &&
    (DASHBOARD_DENSITY_OPTIONS as readonly string[]).includes(value)
  ) {
    return value as DashboardDensity;
  }

  return DEFAULT_DASHBOARD_PREFERENCES.dashboardDensity;
}

/**
 * Validate the settings response before applying dashboard preferences.
 * Invalid or missing fields fall back individually so one malformed value
 * cannot discard the other saved preferences.
 */
export function normalizeDashboardPreferences(
  value: unknown
): DashboardPreferences {
  const source =
    value && typeof value === "object"
      ? (value as Record<string, unknown>)
      : {};

  return {
    defaultForecastHorizon: normalizeHorizon(source.defaultForecastHorizon),
    defaultDateRange: normalizeDateRange(source.defaultDateRange),
    dashboardDensity: normalizeDensity(source.dashboardDensity),
  };
}
