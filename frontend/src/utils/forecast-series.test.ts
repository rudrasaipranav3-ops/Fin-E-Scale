import { describe, expect, it } from "vitest";

import type { ForecastPoint } from "@/types/forecast";

import {
  filterHistoricalSeries,
  splitForecastSeries,
} from "./forecast-series";

function historicalPoint(
  day: number,
  historicalRevenue: number
): ForecastPoint {
  return {
    period: `2026-12-${String(day).padStart(2, "0")}T00:00:00.000Z`,
    historicalRevenue,
    observed: historicalRevenue > 0,
    predictedRevenue: null,
    lowerBound: null,
    upperBound: null,
  };
}

function forecastPoint(day: number, predictedRevenue: number): ForecastPoint {
  return {
    period: `2027-01-${String(day).padStart(2, "0")}T00:00:00.000Z`,
    historicalRevenue: null,
    observed: false,
    predictedRevenue,
    lowerBound: predictedRevenue * 0.9,
    upperBound: predictedRevenue * 1.1,
  };
}

describe("splitForecastSeries", () => {
  it("separates combined historical and forecast points", () => {
    const combined = [
      historicalPoint(1, 120),
      historicalPoint(2, 0),
      forecastPoint(1, 200),
      forecastPoint(2, 210),
    ];

    const result = splitForecastSeries(combined);

    expect(result.historicalPoints).toEqual(combined.slice(0, 2));
    expect(result.forecastPoints).toEqual(combined.slice(2));
  });

  it("treats an empty or missing series as empty", () => {
    expect(splitForecastSeries(undefined)).toEqual({
      forecastPoints: [],
      historicalPoints: [],
    });
    expect(splitForecastSeries([])).toEqual({
      forecastPoints: [],
      historicalPoints: [],
    });
  });

  it("keeps a zero-revenue observed day in the historical series", () => {
    const result = splitForecastSeries([historicalPoint(3, 0)]);

    expect(result.historicalPoints).toHaveLength(1);
    expect(result.historicalPoints[0]?.historicalRevenue).toBe(0);
    expect(result.forecastPoints).toHaveLength(0);
  });
});

describe("filterHistoricalSeries", () => {
  const points = Array.from({ length: 10 }, (_, index) =>
    historicalPoint(index + 1, index * 10)
  );

  it("returns the most recent N points for day-range filters", () => {
    expect(filterHistoricalSeries(points, "7")).toEqual(points.slice(-7));
    expect(filterHistoricalSeries(points, "30")).toEqual(points);
    expect(filterHistoricalSeries(points, "90")).toEqual(points);
    expect(filterHistoricalSeries(points, "180")).toEqual(points);
  });

  it("returns the full available series for all history", () => {
    expect(filterHistoricalSeries(points, "all")).toEqual(points);
  });

  it("supports 180-day and All History filters beyond the model lookback", () => {
    const extended = Array.from({ length: 365 }, (_, index) => ({
      ...historicalPoint(1, index),
      period: new Date(Date.UTC(2026, 0, 1 + index)).toISOString(),
    }));

    expect(filterHistoricalSeries(extended, "180")).toEqual(
      extended.slice(-180)
    );
    expect(filterHistoricalSeries(extended, "all")).toEqual(extended);
  });

  it("returns an empty array for a missing series", () => {
    expect(filterHistoricalSeries(null, "30")).toEqual([]);
    expect(filterHistoricalSeries(undefined, "all")).toEqual([]);
  });
});
