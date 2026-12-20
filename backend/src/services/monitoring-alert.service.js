import prisma from "../lib/prisma.js";
import { buildModelMonitoringOverview } from "./model-monitoring.service.js";

/* =========================================================
   MODEL HEALTH ALERT CONFIGURATION
========================================================= */

export const MONITORING_ALERT_TYPE = "monitoring";

const ACTIVE_SEVERITIES = new Set(["warning", "critical"]);

const DEFAULT_ALERT_PREFERENCES = Object.freeze({
  forecastAlerts: true,
  riskAlerts: true,
  recommendationAlerts: true,
});

const MODEL_PREFERENCE_MAP = Object.freeze({
  segmentation: "riskAlerts",
  churn: "riskAlerts",
  clv: "riskAlerts",
  marketBasket: "riskAlerts",
  recommendations: "recommendationAlerts",
  forecasting: "forecastAlerts",
});

const SIGNAL_TITLES = Object.freeze({
  model_not_run: "Model has not run yet",
  stale_model: "Stale model results",
  stale_model_critical: "Critically stale model results",
  low_customer_coverage: "Low customer coverage",
  partial_customer_coverage: "Partial customer coverage",
  single_segment: "Only one segment detected",
  high_churn_risk_concentration: "High churn risk concentration",
  churn_distribution_drift: "Churn distribution drift",
  low_clv_confidence: "Low CLV confidence",
  clv_value_drift: "CLV value drift",
  recommendations_without_customers: "Recommendations missing customers",
  no_association_rules: "No association rules found",
  no_basket_transactions: "No basket transactions found",
  forecast_accuracy_degraded: "Forecast accuracy degraded",
  limited_forecast_evaluation: "Limited forecast evaluation",
  revenue_drift: "Revenue drift detected",
});

const ALERT_PREFERENCE_SELECT = Object.freeze({
  forecastAlerts: true,
  riskAlerts: true,
  recommendationAlerts: true,
});

/* =========================================================
   HELPERS
========================================================= */

function normalizeNotification(notification) {
  if (!notification) {
    return null;
  }

  return {
    id: notification.id,
    type: notification.type,
    priority: notification.priority,
    title: notification.title,
    message: notification.message,
    read: notification.read,
    relatedDate: notification.relatedDate
      ? notification.relatedDate.toISOString().slice(0, 10)
      : null,
    relatedMetric: notification.relatedMetric,
    createdAt: notification.createdAt.toISOString(),
    updatedAt: notification.updatedAt.toISOString(),
  };
}

function humanizeCode(code) {
  if (!code) {
    return "Model health signal";
  }

  const normalized = String(code).replace(/[_-]+/g, " ").trim();
  return normalized
    ? normalized.charAt(0).toUpperCase() + normalized.slice(1)
    : "Model health signal";
}

function severityWord(severity) {
  return severity === "critical" ? "Critical" : "Warning";
}

function toDateOnly(value) {
  if (!value) {
    return null;
  }

  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return value;
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime())
    ? null
    : date.toISOString().slice(0, 10);
}

function resolvePreferences(settings) {
  const preferences = { ...DEFAULT_ALERT_PREFERENCES };

  if (!settings) {
    return preferences;
  }

  for (const key of Object.keys(DEFAULT_ALERT_PREFERENCES)) {
    if (typeof settings[key] === "boolean") {
      preferences[key] = settings[key];
    }
  }

  return preferences;
}

/* =========================================================
   CANDIDATE ALERT BUILDERS
========================================================= */

function buildModelSignalAlert(model, signal) {
  const label = SIGNAL_TITLES[signal.code] ?? humanizeCode(signal.code);

  return {
    model: model.key,
    code: signal.code,
    severity: signal.severity,
    preference: MODEL_PREFERENCE_MAP[model.key] ?? "riskAlerts",
    priority: signal.severity === "critical" ? "high" : "medium",
    title: `${severityWord(signal.severity)}: ${model.label} — ${label}`,
    message: signal.message,
    relatedDate: toDateOnly(model.lastRunAt),
    relatedMetric: `monitoring:${model.key}:${signal.code}:${signal.severity}`,
  };
}

function buildRevenueDriftAlert(drift) {
  return {
    model: "revenueDrift",
    code: "revenue_drift",
    severity: drift.status,
    preference: "forecastAlerts",
    priority: drift.status === "critical" ? "high" : "medium",
    title: `${severityWord(drift.status)}: ${SIGNAL_TITLES.revenue_drift}`,
    message:
      drift.message ||
      "Completed-order revenue shifted significantly between the comparison windows.",
    relatedDate: toDateOnly(drift.recent?.endDate),
    relatedMetric: `monitoring:revenue_drift:revenue_drift:${drift.status}`,
  };
}

function buildAlertCandidates(overview) {
  if (!overview || overview.status === "no_data") {
    return [];
  }

  const candidates = [];

  for (const model of overview.models) {
    for (const signal of model.signals ?? []) {
      if (!signal || !ACTIVE_SEVERITIES.has(signal.severity)) {
        continue;
      }

      candidates.push(buildModelSignalAlert(model, signal));
    }
  }

  if (overview.drift && ACTIVE_SEVERITIES.has(overview.drift.status)) {
    candidates.push(buildRevenueDriftAlert(overview.drift));
  }

  return candidates;
}

/* =========================================================
   DEDUPED NOTIFICATION CREATION

   Uses the same PostgreSQL transaction-level advisory lock
   strategy as forecast notifications so concurrent sync
   requests cannot create duplicate active alerts.
========================================================= */

async function createMonitoringAlertIfNew(db, { userId, alert }) {
  const relatedDate = alert.relatedDate ? new Date(alert.relatedDate) : null;

  const dedupeKey = JSON.stringify({
    userId: String(userId),
    type: MONITORING_ALERT_TYPE,
    title: alert.title,
    relatedMetric: alert.relatedMetric,
    relatedDate: alert.relatedDate,
  });

  return db.$transaction(async (tx) => {
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtextextended(${dedupeKey}, 0)
      )
    `;

    const existing = await tx.notification.findFirst({
      where: {
        userId,
        type: MONITORING_ALERT_TYPE,
        title: alert.title,
        relatedMetric: alert.relatedMetric,
        relatedDate,
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    if (existing) {
      return {
        created: false,
        notification: normalizeNotification(existing),
      };
    }

    const notification = await tx.notification.create({
      data: {
        userId,
        type: MONITORING_ALERT_TYPE,
        priority: alert.priority,
        title: alert.title,
        message: alert.message,
        relatedDate,
        relatedMetric: alert.relatedMetric,
      },
    });

    return {
      created: true,
      notification: normalizeNotification(notification),
    };
  });
}

/* =========================================================
   SYNC MODEL HEALTH ALERTS

   Computes the current monitoring overview for the user,
   maps active warning/critical signals to in-app
   notifications, respects the existing per-category alert
   preferences, and deduplicates repeat syncs.

   No schema migration and no external notification delivery:
   email/webhook delivery remains outside this scope.
========================================================= */

export async function syncMonitoringAlerts({
  userId,
  now,
  db = prisma,
}) {
  if (!userId) {
    throw new Error("userId is required.");
  }

  const [overview, settings] = await Promise.all([
    buildModelMonitoringOverview({ userId, now, db }),
    db.userSettings.findUnique({
      where: { userId },
      select: ALERT_PREFERENCE_SELECT,
    }),
  ]);

  const preferences = resolvePreferences(settings);
  const candidates = buildAlertCandidates(overview);

  const created = [];
  const skipped = [];
  const suppressed = [];

  for (const alert of candidates) {
    if (!preferences[alert.preference]) {
      suppressed.push({
        model: alert.model,
        code: alert.code,
        severity: alert.severity,
        preference: alert.preference,
      });
      continue;
    }

    const result = await createMonitoringAlertIfNew(db, { userId, alert });

    if (result.created) {
      created.push(result.notification);
    } else {
      skipped.push(result.notification);
    }
  }

  return {
    generatedAt: overview.generatedAt,
    status: overview.status,
    evaluatedSignals: candidates.length,
    createdCount: created.length,
    skippedCount: skipped.length,
    suppressedCount: suppressed.length,
    created,
    skipped,
    suppressed,
  };
}
