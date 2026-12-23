import type { ForecastPoint } from "@/types/forecast";

import type { HistoryFilter } from "./dashboard-preferences";

export interface ForecastSeries {
  forecastPoints: ForecastPoint[];
  historicalPoints: ForecastPoint[];
}

/**
 * Split the combined daily series returned by the forecasting endpoints into
 * predicted and historical series without mutating the response.
 */
export function splitForecastSeries(
  points: ForecastPoint[] | null | undefined
): ForecastSeries {
  const safePoints = Array.isArray(points) ? points : [];

  return {
    forecastPoints: safePoints.filter(
      (point) => point?.predictedRevenue != null
    ),
    historicalPoints: safePoints.filter(
      (point) => point?.historicalRevenue != null
    ),
  };
}

/**
 * Apply the dashboard historical date-range filter to the historical series.
 * Ranges select the most recent N calendar days; "all" returns the available
 * lookback series unchanged.
 */
export function filterHistoricalSeries(
  points: ForecastPoint[] | null | undefined,
  filter: HistoryFilter
): ForecastPoint[] {
  const safePoints = Array.isArray(points) ? points : [];

  if (filter === "all") {
    return safePoints;
  }

  const limit = Number(filter);

  if (!Number.isFinite(limit) || limit <= 0) {
    return safePoints;
  }

  return safePoints.slice(-limit);
}
