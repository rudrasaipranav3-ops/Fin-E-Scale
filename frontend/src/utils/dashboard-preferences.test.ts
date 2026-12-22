import { describe, expect, it } from "vitest";

import {
  DEFAULT_DASHBOARD_PREFERENCES,
  HISTORY_FILTER_OPTIONS,
  getHistoryFilterForDateRange,
  normalizeDashboardPreferences,
} from "./dashboard-preferences";

describe("dashboard preference defaults", () => {
  it("matches the backend settings defaults", () => {
    expect(DEFAULT_DASHBOARD_PREFERENCES).toEqual({
      defaultForecastHorizon: 30,
      defaultDateRange: "30d",
      dashboardDensity: "comfortable",
    });
  });

  it("exposes every settings date range in the history filter options", () => {
    expect(HISTORY_FILTER_OPTIONS).toEqual([
      { value: "7", label: "Last 7 Days" },
      { value: "30", label: "Last 30 Days" },
      { value: "90", label: "Last 90 Days" },
      { value: "180", label: "Last 180 Days" },
      { value: "all", label: "All History" },
    ]);
  });
});

describe("getHistoryFilterForDateRange", () => {
  it("maps saved day ranges to history filters", () => {
    expect(getHistoryFilterForDateRange("7d")).toBe("7");
    expect(getHistoryFilterForDateRange("30d")).toBe("30");
    expect(getHistoryFilterForDateRange("90d")).toBe("90");
    expect(getHistoryFilterForDateRange("180d")).toBe("180");
  });
});

describe("normalizeDashboardPreferences", () => {
  it("keeps valid saved preferred values", () => {
    expect(
      normalizeDashboardPreferences({
        defaultForecastHorizon: 60,
        defaultDateRange: "180d",
        dashboardDensity: "compact",
      })
    ).toEqual({
      defaultForecastHorizon: 60,
      defaultDateRange: "180d",
      dashboardDensity: "compact",
    });
  });

  it("accepts a numeric string horizon from the settings API", () => {
    expect(
      normalizeDashboardPreferences({
        defaultForecastHorizon: "14",
        defaultDateRange: "90d",
        dashboardDensity: "comfortable",
      }).defaultForecastHorizon
    ).toBe(14);
  });

  it("falls back to defaults for missing, null, or non-object payloads", () => {
    expect(normalizeDashboardPreferences(null)).toEqual(
      DEFAULT_DASHBOARD_PREFERENCES
    );
    expect(normalizeDashboardPreferences("invalid")).toEqual(
      DEFAULT_DASHBOARD_PREFERENCES
    );
    expect(normalizeDashboardPreferences({})).toEqual(
      DEFAULT_DASHBOARD_PREFERENCES
    );
  });

  it("falls back per field when individual values are invalid", () => {
    expect(
      normalizeDashboardPreferences({
        defaultForecastHorizon: 45,
        defaultDateRange: "60d",
        dashboardDensity: "cozy",
      })
    ).toEqual(DEFAULT_DASHBOARD_PREFERENCES);

    expect(
      normalizeDashboardPreferences({
        defaultForecastHorizon: 90,
        defaultDateRange: "60d",
        dashboardDensity: "compact",
      })
    ).toEqual({
      defaultForecastHorizon: 90,
      defaultDateRange: "30d",
      dashboardDensity: "compact",
    });
  });
});
