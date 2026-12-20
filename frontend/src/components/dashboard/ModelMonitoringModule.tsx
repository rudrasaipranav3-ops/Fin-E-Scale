"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";

import {
  Activity,
  AlertTriangle,
  BellRing,
  CheckCircle2,
  CircleAlert,
  Clock,
  Database,
  Loader2,
  Minus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from "lucide-react";

const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") ||
  (process.env.NODE_ENV === "production" ? "" : "http://localhost:5001");

type MonitoringStatus =
  | "healthy"
  | "warning"
  | "critical"
  | "missing"
  | "no_data"
  | "insufficient_data";

type SignalSeverity = "info" | "warning" | "critical";

type MonitoringSignal = {
  code: string;
  severity: SignalSeverity;
  message: string;
};

type MonitoringModel = {
  key: string;
  label: string;
  status: MonitoringStatus;
  lastRunAt: string | null;
  ageDays: number | null;
  modelVersion: string | null;
  coveragePercent: number | null;
  sampleSize: number;
  metrics: Record<string, unknown>;
  signals: MonitoringSignal[];
};

type RevenueWindow = {
  startDate: string;
  endDate: string;
  revenue: number;
  orders: number;
};

type RevenueDrift = {
  windowDays: number;
  thresholds: {
    warningPercent: number;
    criticalPercent: number;
  };
  status: MonitoringStatus;
  direction: string;
  revenueChangePercent: number | null;
  orderChangePercent: number | null;
  baseline: RevenueWindow | null;
  recent: RevenueWindow | null;
  message: string;
};

type MonitoringOverview = {
  generatedAt: string;
  status: MonitoringStatus;
  summary: {
    totalModels: number;
    healthyModels: number;
    warningModels: number;
    criticalModels: number;
    missingModels: number;
    staleModels: number;
    activeSignals: number;
    averageCoveragePercent: number | null;
  };
  dataset: {
    active: {
      id: string;
      name: string;
      originalName: string | null;
      status: string;
      rowCount: number;
      uploadedAt: string | null;
      updatedAt: string | null;
    } | null;
    customers: number;
    products: number;
    orders: number;
    completedOrders: number;
    latestOrderAt: string | null;
  };
  drift: RevenueDrift;
  models: MonitoringModel[];
};

type MonitoringResponse = {
  success?: boolean;
  data?: MonitoringOverview;
  message?: string;
};

type AlertSyncResult = {
  evaluatedSignals: number;
  createdCount: number;
  skippedCount: number;
  suppressedCount: number;
};

type AlertSyncResponse = {
  success?: boolean;
  data?: AlertSyncResult;
  message?: string;
};

type AlertSyncStatus = {
  tone: "success" | "error";
  message: string;
};

type StatusMeta = {
  label: string;
  badgeClass: string;
  iconClass: string;
  icon: typeof CheckCircle2;
};

const STATUS_META: Record<string, StatusMeta> = {
  healthy: {
    label: "Healthy",
    badgeClass:
      "border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-300",
    iconClass: "text-emerald-600 dark:text-emerald-400",
    icon: CheckCircle2,
  },
  warning: {
    label: "Warning",
    badgeClass:
      "border-amber-500/30 bg-amber-500/10 text-amber-800 dark:text-amber-300",
    iconClass: "text-amber-600 dark:text-amber-400",
    icon: AlertTriangle,
  },
  critical: {
    label: "Critical",
    badgeClass:
      "border-red-500/30 bg-red-500/10 text-red-700 dark:text-red-300",
    iconClass: "text-red-600 dark:text-red-400",
    icon: CircleAlert,
  },
  missing: {
    label: "Not run",
    badgeClass:
      "border-border dark:border-white/10 bg-muted dark:bg-white/5 text-muted-foreground",
    iconClass: "text-muted-foreground",
    icon: Clock,
  },
  no_data: {
    label: "No data",
    badgeClass:
      "border-border dark:border-white/10 bg-muted dark:bg-white/5 text-muted-foreground",
    iconClass: "text-muted-foreground",
    icon: Database,
  },
  insufficient_data: {
    label: "Insufficient data",
    badgeClass:
      "border-border dark:border-white/10 bg-muted dark:bg-white/5 text-muted-foreground",
    iconClass: "text-muted-foreground",
    icon: Minus,
  },
};

const SEVERITY_STYLES: Record<SignalSeverity, string> = {
  critical:
    "border-red-500/25 bg-red-500/[0.07] text-red-800 dark:text-red-200",
  warning:
    "border-amber-500/25 bg-amber-500/[0.07] text-amber-900 dark:text-amber-200",
  info: "border-border dark:border-white/10 bg-muted dark:bg-white/[0.03] text-foreground/80 dark:text-white/80",
};

const SEVERITY_ICONS: Record<SignalSeverity, typeof CheckCircle2> = {
  critical: CircleAlert,
  warning: AlertTriangle,
  info: Activity,
};

function getStatusMeta(status: string): StatusMeta {
  return STATUS_META[status] ?? STATUS_META.insufficient_data;
}

function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") {
    return null;
  }

  const number = Number(value);
  return Number.isFinite(number) ? number : null;
}

function formatNumber(value: unknown): string {
  const number = toFiniteNumber(value);

  if (number === null) {
    return "—";
  }

  return new Intl.NumberFormat("en-IN").format(number);
}

function formatCurrency(value: unknown): string {
  const number = toFiniteNumber(value);

  if (number === null) {
    return "—";
  }

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(number);
}

function formatPercent(value: unknown, digits = 1): string {
  const number = toFiniteNumber(value);

  if (number === null) {
    return "—";
  }

  return `${number.toFixed(digits)}%`;
}

function formatRatioPercent(value: unknown, digits = 1): string {
  const number = toFiniteNumber(value);

  if (number === null) {
    return "—";
  }

  return `${(number * 100).toFixed(digits)}%`;
}

function formatDecimal(value: unknown, digits = 2): string {
  const number = toFiniteNumber(value);

  if (number === null) {
    return "—";
  }

  return number.toFixed(digits);
}

function formatSignedPercent(value: unknown): string {
  const number = toFiniteNumber(value);

  if (number === null) {
    return "—";
  }

  const sign = number > 0 ? "+" : "";
  return `${sign}${number.toFixed(1)}%`;
}

function formatDate(value: unknown): string {
  if (typeof value !== "string" || !value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(date);
}

function formatDateTime(value: unknown): string {
  if (typeof value !== "string" || !value) {
    return "—";
  }

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return `${new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "UTC",
  }).format(date)} UTC`;
}

function formatAgeDays(value: unknown): string {
  const days = toFiniteNumber(value);

  if (days === null) {
    return "Freshness unavailable";
  }

  if (days < 1) {
    return "Within the last day";
  }

  const rounded = Number.isInteger(days) ? days : days.toFixed(1);
  return `${rounded} day${rounded === 1 ? "" : "s"} old`;
}

function StatusBadge({ status }: { status: string }) {
  const meta = getStatusMeta(status);
  const Icon = meta.icon;

  return (
    <span
      className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${meta.badgeClass}`}
    >
      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
      {meta.label}
    </span>
  );
}

function SummaryCard({
  label,
  metric,
  value,
  hint,
  valueClassName = "text-2xl",
}: {
  label: string;
  metric: string;
  value: ReactNode;
  hint: string;
  valueClassName?: string;
}) {
  return (
    <div className="rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025] p-4 sm:p-5">
      <p className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </p>
      <div
        data-metric={metric}
        className={`mt-2 font-semibold text-foreground dark:text-white ${valueClassName}`}
      >
        {value}
      </div>
      <p className="mt-2 text-xs leading-5 text-muted-foreground">{hint}</p>
    </div>
  );
}

function getModelHighlights(
  model: MonitoringModel
): Array<{ label: string; value: string }> {
  const { metrics } = model;

  switch (model.key) {
    case "segmentation":
      return [
        {
          label: "Customers segmented",
          value: formatNumber(metrics.coveredCustomers ?? model.sampleSize),
        },
        { label: "Clusters", value: formatNumber(metrics.clusterCount) },
        { label: "Average score", value: formatDecimal(metrics.averageScore) },
      ];
    case "churn":
      return [
        {
          label: "High-risk share",
          value: formatPercent(metrics.highRiskShare),
        },
        {
          label: "Avg. churn probability",
          value: formatRatioPercent(metrics.averageChurnProbability),
        },
        {
          label: "Predicted churn rate",
          value: formatPercent(metrics.predictedChurnRate),
        },
      ];
    case "clv":
      return [
        {
          label: "Avg. predicted CLV",
          value: formatCurrency(metrics.averagePredictedValue),
        },
        {
          label: "Total predicted CLV",
          value: formatCurrency(metrics.totalPredictedValue),
        },
        {
          label: "Avg. confidence",
          value: formatRatioPercent(metrics.averageConfidenceScore),
        },
      ];
    case "recommendations":
      return [
        {
          label: "Recommendations",
          value: formatNumber(
            metrics.recommendationCount ?? model.sampleSize
          ),
        },
        {
          label: "Customers covered",
          value: formatNumber(metrics.coveredCustomers),
        },
        {
          label: "Avg. match score",
          value: formatDecimal(metrics.averageScore),
        },
      ];
    case "marketBasket":
      return [
        {
          label: "Transactions",
          value: formatNumber(
            metrics.transactionCount ?? model.sampleSize
          ),
        },
        {
          label: "Association rules",
          value: formatNumber(metrics.associationRuleCount),
        },
        {
          label: "Avg. confidence",
          value: formatRatioPercent(metrics.averageConfidence),
        },
        { label: "Max lift", value: formatDecimal(metrics.maximumLift) },
      ];
    case "forecasting":
      return [
        {
          label: "Horizon",
          value: `${formatNumber(metrics.horizonDays ?? model.sampleSize)} days`,
        },
        {
          label: "Predicted revenue",
          value: formatCurrency(metrics.predictedRevenueTotal),
        },
        { label: "WAPE", value: formatPercent(metrics.wape, 2) },
        {
          label: "Backtest days",
          value: formatNumber(metrics.evaluationDays),
        },
      ];
    default:
      return [
        { label: "Sample size", value: formatNumber(model.sampleSize) },
        {
          label: "Coverage",
          value: formatPercent(model.coveragePercent),
        },
      ];
  }
}

function ModelCard({ model }: { model: MonitoringModel }) {
  const highlights = getModelHighlights(model);

  return (
    <article
      data-model={model.key}
      className="flex min-w-0 flex-col rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025] p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h4 className="text-sm font-semibold text-foreground dark:text-white">
              {model.label}
            </h4>
            {model.modelVersion ? (
              <span className="rounded-full border border-border dark:border-white/10 bg-background/60 dark:bg-white/5 px-2 py-0.5 text-[11px] font-medium text-muted-foreground">
                {model.modelVersion}
              </span>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-muted-foreground">
            {model.lastRunAt
              ? `Last run ${formatDate(model.lastRunAt)} · ${formatAgeDays(model.ageDays)}`
              : "No persisted run yet"}
          </p>
        </div>
        <StatusBadge status={model.status} />
      </div>

      <dl className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
        <div className="rounded-xl border border-border dark:border-white/10 bg-background/50 dark:bg-black/20 p-3">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Sample
          </dt>
          <dd
            data-model-metric="Sample"
            className="mt-1 text-sm font-semibold text-foreground dark:text-white"
          >
            {formatNumber(model.sampleSize)}
          </dd>
        </div>
        <div className="rounded-xl border border-border dark:border-white/10 bg-background/50 dark:bg-black/20 p-3">
          <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
            Coverage
          </dt>
          <dd
            data-model-metric="Coverage"
            className="mt-1 text-sm font-semibold text-foreground dark:text-white"
          >
            {formatPercent(model.coveragePercent)}
          </dd>
        </div>
        {highlights.map((highlight) => (
          <div
            key={highlight.label}
            className="rounded-xl border border-border dark:border-white/10 bg-background/50 dark:bg-black/20 p-3"
          >
            <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
              {highlight.label}
            </dt>
            <dd
              data-model-metric={highlight.label}
              className="mt-1 text-sm font-semibold text-foreground dark:text-white"
            >
              {highlight.value}
            </dd>
          </div>
        ))}
      </dl>

      <div className="mt-4 border-t border-border dark:border-white/10 pt-3">
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          Signals
        </p>

        {model.signals.length > 0 ? (
          <ul
            className="mt-2 space-y-2"
            aria-label={`${model.label} signals`}
          >
            {model.signals.map((signal, index) => {
              const severity = signal.severity in SEVERITY_STYLES
                ? signal.severity
                : "info";
              const Icon = SEVERITY_ICONS[severity];

              return (
                <li
                  key={`${signal.code}-${index}`}
                  data-signal={signal.code}
                  data-severity={severity}
                  className={`flex items-start gap-2 rounded-xl border px-3 py-2 text-xs leading-5 ${SEVERITY_STYLES[severity]}`}
                >
                  <Icon
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{signal.message}</span>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="mt-2 inline-flex items-center gap-2 text-xs text-emerald-800 dark:text-emerald-300">
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            No active risk signals.
          </p>
        )}
      </div>
    </article>
  );
}

function DriftStat({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-xl border border-border dark:border-white/10 bg-background/50 dark:bg-black/20 p-3">
      <dt className="text-[11px] font-medium uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="mt-1 text-sm font-semibold text-foreground dark:text-white">
        {value}
      </dd>
      {hint ? (
        <dd className="mt-1 text-[11px] leading-4 text-muted-foreground">
          {hint}
        </dd>
      ) : null}
    </div>
  );
}

export default function ModelMonitoringModule({
  onSessionExpired,
  onAlertsSynced,
}: {
  onSessionExpired: () => void;
  onAlertsSynced?: () => void | Promise<void>;
}) {
  const [overview, setOverview] = useState<MonitoringOverview | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [syncingAlerts, setSyncingAlerts] = useState(false);
  const [alertStatus, setAlertStatus] = useState<AlertSyncStatus | null>(null);
  const [error, setError] = useState("");

  const loadOverview = useCallback(
    async (initial = false) => {
      if (initial) {
        setLoading(true);
      } else {
        setRefreshing(true);
      }

      setError("");

      try {
        const response = await fetch(`${API_URL}/api/monitoring/overview`, {
          method: "GET",
          credentials: "include",
          headers: { Accept: "application/json" },
          cache: "no-store",
        });

        if (response.status === 401 || response.status === 403) {
          onSessionExpired();
          return;
        }

        const contentType = response.headers.get("content-type");
        const result = contentType?.includes("application/json")
          ? await response.json().catch(() => null)
          : null;
        const payload = result as MonitoringResponse | null;

        if (!response.ok || payload?.success === false) {
          throw new Error(
            payload?.message ||
              `Unable to load model monitoring (${response.status})`
          );
        }

        if (!payload?.data) {
          throw new Error("Monitoring response was empty.");
        }

        setOverview(payload.data);
      } catch (loadError) {
        console.error("Model monitoring loading error:", loadError);
        setError(
          loadError instanceof Error
            ? loadError.message
            : "Unable to load model monitoring."
        );
      } finally {
        if (initial) {
          setLoading(false);
        } else {
          setRefreshing(false);
        }
      }
    },
    [onSessionExpired]
  );

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Fetch when the tab becomes active.
    void loadOverview(true);
  }, [loadOverview]);

  const syncAlerts = useCallback(async () => {
    setSyncingAlerts(true);
    setAlertStatus(null);

    try {
      const response = await fetch(`${API_URL}/api/monitoring/alerts`, {
        method: "POST",
        credentials: "include",
        headers: { Accept: "application/json" },
        cache: "no-store",
      });

      if (response.status === 401 || response.status === 403) {
        onSessionExpired();
        return;
      }

      const contentType = response.headers.get("content-type");
      const result = contentType?.includes("application/json")
        ? await response.json().catch(() => null)
        : null;
      const payload = result as AlertSyncResponse | null;

      if (!response.ok || payload?.success === false) {
        throw new Error(
          payload?.message ||
            `Unable to check model alerts (${response.status})`
        );
      }

      if (!payload?.data) {
        throw new Error("Alert sync response was empty.");
      }

      const data = payload.data;
      const parts: string[] = [];

      if (data.createdCount > 0) {
        parts.push(
          `${formatNumber(data.createdCount)} new alert${
            data.createdCount === 1 ? "" : "s"
          } added to notifications`
        );
      } else if (data.evaluatedSignals === 0) {
        parts.push("No active model signals to alert on");
      } else if (data.skippedCount > 0) {
        parts.push("Active model alerts are already up to date");
      } else {
        parts.push("No new model alerts were created");
      }

      if (data.suppressedCount > 0) {
        parts.push(
          `${formatNumber(data.suppressedCount)} signal${
            data.suppressedCount === 1 ? "" : "s"
          } muted by notification settings`
        );
      }

      setAlertStatus({
        tone: "success",
        message: `${parts.join(" · ")}.`,
      });

      await onAlertsSynced?.();
    } catch (syncError) {
      console.error("Model alert sync error:", syncError);
      setAlertStatus({
        tone: "error",
        message:
          syncError instanceof Error
            ? syncError.message
            : "Unable to check model alerts.",
      });
    } finally {
      setSyncingAlerts(false);
    }
  }, [onAlertsSynced, onSessionExpired]);

  const isBusy = loading || refreshing;

  return (
    <section
      aria-labelledby="model-monitoring-heading"
      className="space-y-5"
    >
      <header className="rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025] p-5 sm:p-6">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-3">
              <Activity
                className="h-5 w-5 text-violet-600 dark:text-violet-300"
                aria-hidden="true"
              />
            </div>

            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.16em] text-violet-600 dark:text-violet-300">
                Model health &amp; drift signals
              </p>
              <h2
                id="model-monitoring-heading"
                className="mt-1 text-xl font-semibold text-foreground dark:text-white sm:text-2xl"
              >
                Model Monitoring
              </h2>
              <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
                Read-only diagnostics computed from persisted ML outputs,
                active dataset coverage, and recent revenue windows. Alert
                checks create in-app notifications only.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {overview ? (
              <span className="text-xs text-muted-foreground">
                Evaluated {formatDateTime(overview.generatedAt)}
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => void syncAlerts()}
              disabled={isBusy || syncingAlerts || !overview}
              aria-label="Check alerts for model health signals"
              title="Create in-app notifications from active model health signals"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2.5 text-sm font-medium text-violet-700 transition hover:border-violet-500/40 hover:bg-violet-500/15 disabled:cursor-not-allowed disabled:opacity-60 dark:text-violet-200"
            >
              {syncingAlerts ? (
                <Loader2
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <BellRing className="h-4 w-4" aria-hidden="true" />
              )}
              {syncingAlerts ? "Checking..." : "Check alerts"}
            </button>

            <button
              type="button"
              onClick={() => void loadOverview(false)}
              disabled={isBusy}
              aria-label="Refresh model monitoring"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-border dark:border-white/15 bg-muted dark:bg-white/5 px-4 py-2.5 text-sm font-medium text-foreground dark:text-white transition hover:bg-muted dark:hover:bg-white/10 disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isBusy ? (
                <Loader2
                  className="h-4 w-4 animate-spin"
                  aria-hidden="true"
                />
              ) : (
                <RefreshCw className="h-4 w-4" aria-hidden="true" />
              )}
              {isBusy ? "Refreshing..." : "Refresh"}
            </button>
          </div>
        </div>

        {overview ? (
          <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2 border-t border-border dark:border-white/10 pt-4 text-xs text-muted-foreground">
            <span className="inline-flex items-center gap-2 font-medium text-foreground/80 dark:text-white/80">
              <Database className="h-4 w-4" aria-hidden="true" />
              {overview.dataset.active
                ? overview.dataset.active.name
                : "No active dataset"}
            </span>
            <span>
              Latest order {formatDate(overview.dataset.latestOrderAt)}
            </span>
            <span>{formatNumber(overview.dataset.customers)} customers</span>
            <span>{formatNumber(overview.dataset.products)} products</span>
            <span>
              {formatNumber(overview.dataset.completedOrders)} completed
              orders
            </span>
            {overview.dataset.active ? (
              <span>
                {formatNumber(overview.dataset.active.rowCount)} imported rows
              </span>
            ) : null}
          </div>
        ) : null}
      </header>

      {alertStatus ? (
        <div
          role={alertStatus.tone === "error" ? "alert" : "status"}
          className={`flex items-start gap-3 rounded-2xl border p-4 text-sm ${
            alertStatus.tone === "error"
              ? "border-red-500/25 bg-red-500/[0.07] text-red-800 dark:text-red-200"
              : "border-emerald-500/25 bg-emerald-500/[0.07] text-emerald-800 dark:text-emerald-200"
          }`}
        >
          {alertStatus.tone === "error" ? (
            <AlertTriangle
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          ) : (
            <CheckCircle2
              className="mt-0.5 h-4 w-4 shrink-0"
              aria-hidden="true"
            />
          )}
          <div>
            <p className="font-semibold">
              {alertStatus.tone === "error"
                ? "Alert check failed"
                : "Model alerts checked"}
            </p>
            <p className="mt-0.5 leading-6">{alertStatus.message}</p>
          </div>
        </div>
      ) : null}

      {error ? (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-red-500/25 bg-red-500/[0.07] p-4 text-sm text-red-800 dark:text-red-200"
        >
          <AlertTriangle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <div>
            <p className="font-semibold">Monitoring unavailable</p>
            <p className="mt-0.5 leading-6">{error}</p>
          </div>
        </div>
      ) : null}

      {loading && !overview ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025] p-6 text-sm text-muted-foreground"
        >
          <Loader2 className="h-5 w-5 animate-spin" aria-hidden="true" />
          Loading model health and drift signals...
        </div>
      ) : null}

      {overview ? (
        <>
          {overview.status === "no_data" ? (
            <div className="rounded-2xl border border-dashed border-border dark:border-white/15 bg-muted/60 dark:bg-white/[0.015] p-5 text-sm">
              <p className="font-semibold text-foreground dark:text-white">
                No model outputs yet
              </p>
              <p className="mt-1 leading-6 text-muted-foreground">
                Upload a dataset and run an analytics module to populate
                model health, coverage, and drift diagnostics.
              </p>
            </div>
          ) : null}

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <SummaryCard
              label="Overall health"
              metric="Overall Health"
              value={<StatusBadge status={overview.status} />}
              valueClassName="flex"
              hint={`${overview.summary.healthyModels} healthy · ${overview.summary.warningModels} warning · ${overview.summary.criticalModels} critical`}
            />
            <SummaryCard
              label="Models reporting"
              metric="Models Reporting"
              value={`${formatNumber(
                overview.summary.totalModels - overview.summary.missingModels
              )} / ${formatNumber(overview.summary.totalModels)}`}
              hint={
                overview.summary.missingModels > 0
                  ? `${formatNumber(
                      overview.summary.missingModels
                    )} module${
                      overview.summary.missingModels === 1 ? "" : "s"
                    } not run yet`
                  : "All modules have persisted outputs"
              }
            />
            <SummaryCard
              label="Active signals"
              metric="Active Signals"
              value={formatNumber(overview.summary.activeSignals)}
              hint={`${formatNumber(
                overview.summary.staleModels
              )} stale · ${formatNumber(
                overview.summary.criticalModels
              )} critical`}
            />
            <SummaryCard
              label="Average coverage"
              metric="Average Coverage"
              value={formatPercent(overview.summary.averageCoveragePercent)}
              hint="Across customer-level models"
            />
          </div>

          <section
            aria-labelledby="monitoring-drift-heading"
            className="rounded-2xl border border-border dark:border-white/10 bg-muted dark:bg-white/[0.025] p-5 sm:p-6"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <div
                  className={`rounded-xl border border-border dark:border-white/10 bg-background/50 dark:bg-black/20 p-3 ${
                    getStatusMeta(overview.drift.status).iconClass
                  }`}
                >
                  {overview.drift.direction === "increasing" ? (
                    <TrendingUp
                      className="h-5 w-5"
                      aria-hidden="true"
                    />
                  ) : overview.drift.direction === "decreasing" ? (
                    <TrendingDown
                      className="h-5 w-5"
                      aria-hidden="true"
                    />
                  ) : (
                    <Minus className="h-5 w-5" aria-hidden="true" />
                  )}
                </div>

                <div className="min-w-0">
                  <h3
                    id="monitoring-drift-heading"
                    className="text-base font-semibold text-foreground dark:text-white"
                  >
                    Revenue Drift Signal
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-muted-foreground">
                    Latest {overview.drift.windowDays}-day window compared
                    with the preceding {overview.drift.windowDays}-day
                    window, anchored to the latest completed order.
                  </p>
                </div>
              </div>

              <StatusBadge status={overview.drift.status} />
            </div>

            <p className="mt-4 text-sm leading-6 text-foreground/80 dark:text-white/80">
              {overview.drift.message}
            </p>

            <dl className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              <DriftStat
                label="Revenue shift"
                value={formatSignedPercent(
                  overview.drift.revenueChangePercent
                )}
                hint={`Warning ±${overview.drift.thresholds.warningPercent}% · critical ±${overview.drift.thresholds.criticalPercent}%`}
              />
              <DriftStat
                label="Order shift"
                value={formatSignedPercent(
                  overview.drift.orderChangePercent
                )}
                hint="Completed orders in the same windows"
              />
              <DriftStat
                label="Recent window"
                value={formatCurrency(overview.drift.recent?.revenue)}
                hint={
                  overview.drift.recent
                    ? `${formatDate(
                        overview.drift.recent.startDate
                      )} – ${formatDate(
                        overview.drift.recent.endDate
                      )} · ${formatNumber(
                        overview.drift.recent.orders
                      )} orders`
                    : "No completed orders in range"
                }
              />
              <DriftStat
                label="Previous window"
                value={formatCurrency(overview.drift.baseline?.revenue)}
                hint={
                  overview.drift.baseline
                    ? `${formatDate(
                        overview.drift.baseline.startDate
                      )} – ${formatDate(
                        overview.drift.baseline.endDate
                      )} · ${formatNumber(
                        overview.drift.baseline.orders
                      )} orders`
                    : "No baseline window available"
                }
              />
            </dl>
          </section>

          <section
            aria-labelledby="monitoring-models-heading"
            className="space-y-3"
          >
            <div className="flex flex-wrap items-end justify-between gap-2">
              <div>
                <h3
                  id="monitoring-models-heading"
                  className="text-base font-semibold text-foreground dark:text-white"
                >
                  Model Health
                </h3>
                <p className="mt-1 text-xs leading-5 text-muted-foreground">
                  Freshness, coverage, confidence, accuracy, and drift
                  signals for each persisted ML module.
                </p>
              </div>
              <p className="text-xs text-muted-foreground">
                {formatNumber(overview.models.length)} modules tracked
              </p>
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
              {overview.models.map((model) => (
                <ModelCard key={model.key} model={model} />
              ))}
            </div>
          </section>
        </>
      ) : null}
    </section>
  );
}
