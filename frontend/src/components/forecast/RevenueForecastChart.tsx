"use client";

import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";

import type { ForecastPoint } from "@/types/forecast";
import {
  formatCurrency,
  formatShortDate,
} from "@/utils/forecast";

interface RevenueForecastChartProps {
  points: ForecastPoint[];
}

interface ChartPoint {
  date: string;
  historicalRevenue: number | null;
  predictedRevenue: number | null;
  lowerBound: number | null;
  upperBound: number | null;
}

function buildChartData(
  points: ForecastPoint[]
): ChartPoint[] {
  return points.map((point) => ({
    date: point.period,
    historicalRevenue:
      point.historicalRevenue ?? null,
    predictedRevenue: point.predictedRevenue,
    lowerBound:
      point.lowerBound ?? null,
    upperBound:
      point.upperBound ?? null,
  }));
}

function formatAxisDate(value: string) {
  return formatShortDate(value);
}

function formatYAxis(value: number) {
  if (value >= 1000000) {
    return `₹${(value / 1000000).toFixed(1)}M`;
  }

  if (value >= 1000) {
    return `₹${(value / 1000).toFixed(0)}K`;
  }

  return `₹${value}`;
}

function ForecastTooltip({
  active,
  payload,
  label,
}: {
  active?: boolean;
  payload?: Array<{
    dataKey?: string;
    value?: number | string;
    name?: string;
  }>;
  label?: string;
}) {
  if (!active || !payload || payload.length === 0) {
    return null;
  }

  return (
    <div className="rounded-xl border border-border dark:border-white/10 bg-card/95 p-4 shadow-xl backdrop-blur-xl">
      <p className="mb-3 text-sm font-semibold text-foreground">
        {label
          ? formatShortDate(label)
          : "Forecast"}
      </p>

      <div className="space-y-2">
        {payload.map((item) => {
          if (
            item.value === null ||
            item.value === undefined
          ) {
            return null;
          }

          const value = Number(item.value);

          if (!Number.isFinite(value)) {
            return null;
          }

          let labelText = item.name ?? item.dataKey ?? "";

          if (
            item.dataKey ===
            "historicalRevenue"
          ) {
            labelText = "Historical Revenue";
          }

          if (
            item.dataKey ===
            "predictedRevenue"
          ) {
            labelText = "Predicted Revenue";
          }

          if (
            item.dataKey === "lowerBound"
          ) {
            labelText = "Lower Bound";
          }

          if (
            item.dataKey === "upperBound"
          ) {
            labelText = "Upper Bound";
          }

          return (
            <div
              key={`${item.dataKey}-${labelText}`}
              className="flex items-center justify-between gap-6 text-sm"
            >
              <span className="text-muted-foreground">
                {labelText}
              </span>

              <span className="font-semibold text-foreground">
                {formatCurrency(value)}
              </span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export default function RevenueForecastChart({
  points,
}: RevenueForecastChartProps) {
  const chartData = buildChartData(points);

  const predictedValues = chartData
    .map((point) => point.predictedRevenue)
    .filter(
      (value): value is number =>
        value !== null &&
        value !== undefined &&
        Number.isFinite(value)
    );

  if (chartData.length === 0) {
    return (
      <section className="rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.035] p-6 shadow-[0_20px_70px_rgba(0,0,0,.15)] backdrop-blur-xl">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Revenue Forecast
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            V4.1 predicted revenue for the
            forecast horizon.
          </p>
        </div>

        <div className="flex h-[360px] items-center justify-center">
          <p className="text-sm text-muted-foreground">
            No forecast data available.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section className="rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.035] p-6 shadow-[0_20px_70px_rgba(0,0,0,.15)] backdrop-blur-xl">
      {/* HEADER */}
      <div className="mb-6 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
        <div>
          <h2 className="text-lg font-semibold text-foreground">
            Revenue Forecast
          </h2>

          <p className="mt-1 text-sm text-muted-foreground">
            Historical revenue, V4.1 predicted revenue,
            and forecast uncertainty bounds.
          </p>
        </div>

        <div className="rounded-lg bg-blue-500/10 px-3 py-2 text-xs font-medium text-blue-700 dark:text-blue-300">
          V4.1 AI Forecast
        </div>
      </div>

      {/* CHART */}
      <div className="h-[360px] w-full">
        <ResponsiveContainer
          width="100%"
          height="100%"
        >
          <LineChart
            data={chartData}
            margin={{
              top: 10,
              right: 20,
              left: 10,
              bottom: 10,
            }}
          >
            <CartesianGrid
              strokeDasharray="3 3"
              vertical={false}
              stroke="var(--chart-grid-strong)"
            />

            <XAxis
              dataKey="date"
              tickFormatter={
                formatAxisDate
              }
              tick={{
                fontSize: 12,
                fill: "var(--chart-tick)",
              }}
              minTickGap={30}
            />

            <YAxis
              tickFormatter={
                formatYAxis
              }
              tick={{
                fontSize: 12,
                fill: "var(--chart-tick)",
              }}
              width={70}
            />

            <Tooltip
              content={
                <ForecastTooltip />
              }
            />

            <Legend wrapperStyle={{ color: "var(--chart-legend)", fontSize: 13, fontWeight: 500 }} />

            <Line
              type="monotone"
              dataKey="historicalRevenue"
              name="Historical Revenue"
              stroke="var(--chart-2)"
              strokeWidth={2}
              dot={false}
              activeDot={{
                r: 4,
              }}
            />

            <Line
              type="monotone"
              dataKey="predictedRevenue"
              name="Predicted Revenue"
              stroke="#8b5cf6"
              strokeWidth={3}
              dot={false}
              activeDot={{
                r: 5,
              }}
            />

            <Line
              type="monotone"
              dataKey="lowerBound"
              name="Lower Bound"
              stroke="#94a3b8"
              strokeWidth={1.5}
              strokeDasharray="5 5"
              dot={false}
            />

            <Line
              type="monotone"
              dataKey="upperBound"
              name="Upper Bound"
              stroke="#94a3b8"
              strokeWidth={1.5}
              strokeDasharray="5 5"
              dot={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* SUMMARY */}
      <div className="mt-5 grid grid-cols-1 gap-3 border-t border-border dark:border-white/10 pt-5 sm:grid-cols-3">
        <div>
          <p className="text-xs text-muted-foreground">
            Forecast Days
          </p>

          <p className="mt-1 text-lg font-semibold text-foreground">
            {predictedValues.length}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">
            Highest Prediction
          </p>

          <p className="mt-1 text-lg font-semibold text-foreground">
            {formatCurrency(
              predictedValues.length > 0
                ? Math.max(...predictedValues)
                : null
            )}
          </p>
        </div>

        <div>
          <p className="text-xs text-muted-foreground">
            Lowest Prediction
          </p>

          <p className="mt-1 text-lg font-semibold text-foreground">
            {formatCurrency(
              predictedValues.length > 0
                ? Math.min(...predictedValues)
                : null
            )}
          </p>
        </div>
      </div>
    </section>
  );
}