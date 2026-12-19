import prisma from "../lib/prisma.js";

/* =========================================================
   MODEL MONITORING CONFIGURATION
========================================================= */

const DAY_MS = 24 * 60 * 60 * 1000;

export const MONITORING_THRESHOLDS = Object.freeze({
  staleWarningDays: 14,
  staleCriticalDays: 30,
  lowCoveragePercent: 80,
  criticalCoveragePercent: 50,
  highChurnSharePercent: 50,
  churnDriftWarningPoints: 20,
  churnDriftCriticalPoints: 40,
  clvLowConfidence: 0.5,
  clvDriftWarningPercent: 40,
  clvDriftCriticalPercent: 75,
  forecastWapeWarningPercent: 25,
  forecastWapeCriticalPercent: 50,
  forecastLimitedEvaluationDays: 14,
  forecastCriticalEvaluationDays: 7,
  revenueDriftWindowDays: 28,
  revenueDriftWarningPercent: 40,
  revenueDriftCriticalPercent: 75,
});

const MODEL_LABELS = Object.freeze({
  segmentation: "Customer Segmentation",
  churn: "Churn Prediction",
  clv: "Customer Lifetime Value",
  recommendations: "Product Recommendations",
  marketBasket: "Market Basket Analysis",
  forecasting: "Sales Forecasting",
});

/* =========================================================
   GENERIC HELPERS
========================================================= */

function toFiniteNumber(value, fallback = 0) {
  const number = Number(value);

  return Number.isFinite(number) ? number : fallback;
}

function round(value, decimals = 2) {
  const multiplier = 10 ** decimals;

  return (
    Math.round((toFiniteNumber(value) + Number.EPSILON) * multiplier) /
    multiplier
  );
}

function roundNullable(value, decimals = 2) {
  if (value === null || value === undefined) {
    return null;
  }

  const number = Number(value);

  return Number.isFinite(number) ? round(number, decimals) : null;
}

function mean(values) {
  if (!Array.isArray(values) || values.length === 0) {
    return null;
  }

  const numeric = values.filter((value) => Number.isFinite(value));

  if (numeric.length === 0) {
    return null;
  }

  return numeric.reduce((total, value) => total + value, 0) / numeric.length;
}

function percent(part, whole) {
  if (!whole || whole <= 0) {
    return null;
  }

  return round(Math.min(100, Math.max(0, (part / whole) * 100)), 1);
}

function ageInDays(earlier, later) {
  if (!earlier) {
    return null;
  }

  const date = earlier instanceof Date ? earlier : new Date(earlier);

  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return Math.max(0, (later.getTime() - date.getTime()) / DAY_MS);
}

function toIso(value) {
  if (!value) {
    return null;
  }

  const date = value instanceof Date ? value : new Date(value);

  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toDateKey(date) {
  return date.toISOString().slice(0, 10);
}

function startOfUtcDay(date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate())
  );
}

function addUtcDays(date, days) {
  const next = new Date(date);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function createSignal(code, severity, message) {
  return { code, severity, message };
}

function coverageSignal(coveragePercent, label) {
  if (coveragePercent === null || coveragePercent === undefined) {
    return null;
  }

  if (coveragePercent < MONITORING_THRESHOLDS.criticalCoveragePercent) {
    return createSignal(
      "low_customer_coverage",
      "critical",
      `${label} covers ${coveragePercent}% of customers (below ${MONITORING_THRESHOLDS.criticalCoveragePercent}%).`
    );
  }

  if (coveragePercent < MONITORING_THRESHOLDS.lowCoveragePercent) {
    return createSignal(
      "partial_customer_coverage",
      "warning",
      `${label} covers ${coveragePercent}% of customers (target ${MONITORING_THRESHOLDS.lowCoveragePercent}% or higher).`
    );
  }

  return null;
}

function finalizeModel({
  key,
  label = MODEL_LABELS[key],
  lastRunAt,
  modelVersion = null,
  coveragePercent = null,
  sampleSize = 0,
  metrics = {},
  signals = [],
  now,
}) {
  const normalizedLastRunAt = toIso(lastRunAt);

  if (!normalizedLastRunAt) {
    return {
      key,
      label,
      status: "missing",
      lastRunAt: null,
      ageDays: null,
      modelVersion: null,
      coveragePercent: null,
      sampleSize: 0,
      metrics,
      signals: [
        createSignal(
          "model_not_run",
          "warning",
          `${label} has not produced results yet. Run the module to begin monitoring.`
        ),
      ],
    };
  }

  const combinedSignals = signals.filter(Boolean);
  const days = ageInDays(normalizedLastRunAt, now);

  if (days !== null && days > MONITORING_THRESHOLDS.staleCriticalDays) {
    combinedSignals.push(
      createSignal(
        "stale_model_critical",
        "critical",
        `${label} results are ${Math.floor(days)} days old (refresh recommended within ${MONITORING_THRESHOLDS.staleCriticalDays} days).`
      )
    );
  } else if (days !== null && days > MONITORING_THRESHOLDS.staleWarningDays) {
    combinedSignals.push(
      createSignal(
        "stale_model",
        "warning",
        `${label} results are ${Math.floor(days)} days old; rerun to refresh monitoring.`
      )
    );
  }

  let status = "healthy";

  for (const signal of combinedSignals) {
    if (signal.severity === "critical") {
      status = "critical";
      break;
    }

    if (signal.severity === "warning" && status === "healthy") {
      status = "warning";
    }
  }

  return {
    key,
    label,
    status,
    lastRunAt: normalizedLastRunAt,
    ageDays: days === null ? null : round(days, 1),
    modelVersion: modelVersion || null,
    coveragePercent,
    sampleSize,
    metrics,
    signals: combinedSignals,
  };
}

/* =========================================================
   REVENUE WINDOW SHIFT

   Compares the most recent 28-day window against the
   preceding 28-day window, anchored on the latest completed
   order date so imported historical datasets remain
   comparable instead of aging into permanent "recent"
   zero-revenue windows.
========================================================= */

export function calculateRevenueDrift(
  orders,
  { windowDays = MONITORING_THRESHOLDS.revenueDriftWindowDays } = {}
) {
  const completedOrders = (Array.isArray(orders) ? orders : [])
    .map((order) => ({
      date: new Date(order.orderDate),
      amount: toFiniteNumber(order.totalAmount),
    }))
    .filter((order) => !Number.isNaN(order.date.getTime()));

  const base = {
    windowDays,
    thresholds: {
      warningPercent: MONITORING_THRESHOLDS.revenueDriftWarningPercent,
      criticalPercent: MONITORING_THRESHOLDS.revenueDriftCriticalPercent,
    },
  };

  if (completedOrders.length === 0) {
    return {
      ...base,
      status: "insufficient_data",
      direction: "insufficient_data",
      revenueChangePercent: null,
      orderChangePercent: null,
      baseline: null,
      recent: null,
      message:
        "No completed orders are available to compare revenue windows.",
    };
  }

  const latestTimestamp = Math.max(
    ...completedOrders.map((order) => order.date.getTime())
  );
  const anchorDay = startOfUtcDay(new Date(latestTimestamp));
  const recentStartDay = addUtcDays(anchorDay, -(windowDays - 1));
  const baselineEndDay = addUtcDays(recentStartDay, -1);
  const baselineStartDay = addUtcDays(baselineEndDay, -(windowDays - 1));

  const recent = { startDate: toDateKey(recentStartDay), endDate: toDateKey(anchorDay), revenue: 0, orders: 0 };
  const baseline = { startDate: toDateKey(baselineStartDay), endDate: toDateKey(baselineEndDay), revenue: 0, orders: 0 };

  for (const order of completedOrders) {
    const key = toDateKey(order.date);

    if (key >= recent.startDate && key <= recent.endDate) {
      recent.revenue += order.amount;
      recent.orders += 1;
    } else if (key >= baseline.startDate && key <= baseline.endDate) {
      baseline.revenue += order.amount;
      baseline.orders += 1;
    }
  }

  recent.revenue = round(recent.revenue, 2);
  baseline.revenue = round(baseline.revenue, 2);

  if (recent.orders === 0 && baseline.orders === 0) {
    return {
      ...base,
      status: "insufficient_data",
      direction: "insufficient_data",
      revenueChangePercent: null,
      orderChangePercent: null,
      baseline,
      recent,
      message:
        "No completed orders fall inside the two most recent comparison windows.",
    };
  }

  if (baseline.revenue <= 0) {
    return {
      ...base,
      status: "insufficient_data",
      direction: recent.revenue > 0 ? "increasing" : "stable",
      revenueChangePercent: null,
      orderChangePercent: null,
      baseline,
      recent,
      message:
        "The baseline window has no revenue, so a percentage shift cannot be calculated.",
    };
  }

  const revenueChangePercent = round(
    ((recent.revenue - baseline.revenue) / baseline.revenue) * 100,
    1
  );

  const orderChangePercent =
    baseline.orders > 0
      ? round(((recent.orders - baseline.orders) / baseline.orders) * 100, 1)
      : null;

  const absoluteChange = Math.abs(revenueChangePercent);
  let status = "healthy";

  if (absoluteChange >= MONITORING_THRESHOLDS.revenueDriftCriticalPercent) {
    status = "critical";
  } else if (absoluteChange >= MONITORING_THRESHOLDS.revenueDriftWarningPercent) {
    status = "warning";
  }

  let direction = "stable";

  if (revenueChangePercent > 5) {
    direction = "increasing";
  } else if (revenueChangePercent < -5) {
    direction = "decreasing";
  }

  let message;

  if (status === "healthy") {
    message = `Revenue ${direction === "stable" ? "held steady" : direction === "increasing" ? "increased" : "decreased"} ${Math.abs(revenueChangePercent)}% between the two ${windowDays}-day windows.`;
  } else {
    message = `Revenue ${direction === "increasing" ? "spiked" : "dropped"} ${Math.abs(revenueChangePercent)}% versus the previous ${windowDays}-day window; review demand and forecast inputs.`;
  }

  return {
    ...base,
    status,
    direction,
    revenueChangePercent,
    orderChangePercent,
    baseline,
    recent,
    message,
  };
}

/* =========================================================
   MODEL RUN LOADERS
========================================================= */

async function loadLatestRun(
  db,
  model,
  userId,
  dateField,
  select
) {
  const latest = await db[model].findFirst({
    where: { userId },
    orderBy: { [dateField]: "desc" },
    select: { [dateField]: true },
  });

  if (!latest) {
    return { latestDate: null, latestRun: [], previousDate: null, previousRun: [] };
  }

  const latestDate = latest[dateField];

  const [latestRun, previous] = await Promise.all([
    db[model].findMany({
      where: { userId, [dateField]: latestDate },
      select,
    }),
    db[model].findFirst({
      where: { userId, [dateField]: { lt: latestDate } },
      orderBy: { [dateField]: "desc" },
      select: { [dateField]: true },
    }),
  ]);

  let previousRun = [];
  let previousDate = null;

  if (previous) {
    previousDate = previous[dateField];
    previousRun = await db[model].findMany({
      where: { userId, [dateField]: previousDate },
      select,
    });
  }

  return { latestDate, latestRun, previousDate, previousRun };
}

function summarizeChurnRun(rows) {
  const probabilities = rows.map((row) =>
    toFiniteNumber(row.churnProbability)
  );
  const highRiskCount = rows.filter(
    (row) => String(row.riskLevel || "").toUpperCase() === "HIGH"
  ).length;
  const mediumRiskCount = rows.filter(
    (row) => String(row.riskLevel || "").toUpperCase() === "MEDIUM"
  ).length;
  const lowRiskCount = rows.filter(
    (row) => String(row.riskLevel || "").toUpperCase() === "LOW"
  ).length;
  const predictedChurnCount = rows.filter((row) => row.predictedChurn === true).length;
  const sampleSize = rows.length;
  const uniqueCustomers = new Set(rows.map((row) => row.customerId)).size;

  return {
    sampleSize,
    uniqueCustomers,
    averageProbability: round(mean(probabilities) ?? 0, 4),
    highRiskShare: sampleSize > 0 ? round((highRiskCount / sampleSize) * 100, 1) : 0,
    predictedChurnRate:
      sampleSize > 0 ? round((predictedChurnCount / sampleSize) * 100, 1) : 0,
    highRiskCount,
    mediumRiskCount,
    lowRiskCount,
  };
}

function summarizeClvRun(rows) {
  const values = rows.map((row) => toFiniteNumber(row.predictedValue));
  const confidenceValues = rows
    .map((row) => row.confidenceScore)
    .filter((value) => value !== null && value !== undefined)
    .map((value) => toFiniteNumber(value));
  const sampleSize = rows.length;
  const totalPredictedValue = round(
    values.reduce((total, value) => total + value, 0),
    2
  );

  return {
    sampleSize,
    uniqueCustomers: new Set(rows.map((row) => row.customerId)).size,
    totalPredictedValue,
    averagePredictedValue:
      sampleSize > 0 ? round(totalPredictedValue / sampleSize, 2) : 0,
    averageConfidenceScore:
      confidenceValues.length > 0
        ? round(mean(confidenceValues) ?? 0, 4)
        : null,
  };
}

/* =========================================================
   MODEL MONITORS
========================================================= */

async function buildSegmentationMonitor({
  db,
  userId,
  totalCustomers,
  now,
}) {
  const { latestDate, latestRun } = await loadLatestRun(
    db,
    "customerSegment",
    userId,
    "createdAt",
    {
      customerId: true,
      clusterNumber: true,
      score: true,
    }
  );

  const sampleSize = latestRun.length;
  const clusters = new Set(latestRun.map((row) => row.clusterNumber)).size;
  const coveredCustomers = new Set(latestRun.map((row) => row.customerId)).size;
  const coveragePercent = percent(coveredCustomers, totalCustomers);
  const scores = latestRun
    .map((row) => row.score)
    .filter((value) => value !== null && value !== undefined)
    .map((value) => toFiniteNumber(value));

  const signals = [coverageSignal(coveragePercent, MODEL_LABELS.segmentation)];

  if (sampleSize > 0 && clusters < 2) {
    signals.push(
      createSignal(
        "single_segment",
        "warning",
        "Segmentation produced only one cluster; review input diversity and clustering features."
      )
    );
  }

  return finalizeModel({
    key: "segmentation",
    lastRunAt: latestDate,
    modelVersion: null,
    coveragePercent,
    sampleSize,
    metrics: {
      customerCount: sampleSize,
      coveredCustomers,
      clusterCount: clusters,
      averageScore: roundNullable(mean(scores), 3),
    },
    signals,
    now,
  });
}

async function buildChurnMonitor({ db, userId, totalCustomers, now }) {
  const { latestDate, latestRun, previousDate, previousRun } =
    await loadLatestRun(db, "churnPrediction", userId, "predictionDate", {
      customerId: true,
      churnProbability: true,
      riskLevel: true,
      predictedChurn: true,
      modelVersion: true,
    });

  const current = summarizeChurnRun(latestRun);
  const coveragePercent = percent(current.uniqueCustomers, totalCustomers);
  const signals = [coverageSignal(coveragePercent, MODEL_LABELS.churn)];

  if (current.sampleSize > 0 && current.highRiskShare >= MONITORING_THRESHOLDS.highChurnSharePercent) {
    signals.push(
      createSignal(
        "high_churn_risk_concentration",
        "warning",
        `${current.highRiskShare}% of evaluated customers are high churn risk (threshold ${MONITORING_THRESHOLDS.highChurnSharePercent}%).`
      )
    );
  }

  const metrics = {
    customersEvaluated: current.sampleSize,
    averageChurnProbability: current.averageProbability,
    predictedChurnRate: current.predictedChurnRate,
    highRiskShare: current.highRiskShare,
    highRiskCount: current.highRiskCount,
    mediumRiskCount: current.mediumRiskCount,
    lowRiskCount: current.lowRiskCount,
  };

  if (previousRun.length > 0) {
    const previous = summarizeChurnRun(previousRun);
    const averageProbabilityDelta = round(
      (current.averageProbability - previous.averageProbability) * 100,
      1
    );
    const highRiskShareDelta = round(
      current.highRiskShare - previous.highRiskShare,
      1
    );
    const largestShift = Math.max(
      Math.abs(averageProbabilityDelta),
      Math.abs(highRiskShareDelta)
    );

    metrics.previousRunAt = toIso(previousDate);
    metrics.previousAverageChurnProbability = previous.averageProbability;
    metrics.previousHighRiskShare = previous.highRiskShare;
    metrics.averageProbabilityChangePoints = averageProbabilityDelta;
    metrics.highRiskShareChangePoints = highRiskShareDelta;

    if (largestShift >= MONITORING_THRESHOLDS.churnDriftCriticalPoints) {
      signals.push(
        createSignal(
          "churn_distribution_drift",
          "critical",
          `Churn score distribution shifted sharply since ${previousDate.toISOString().slice(0, 10)} (${averageProbabilityDelta >= 0 ? "+" : ""}${averageProbabilityDelta} pts average probability, ${highRiskShareDelta >= 0 ? "+" : ""}${highRiskShareDelta} pts high-risk share).`
        )
      );
    } else if (largestShift >= MONITORING_THRESHOLDS.churnDriftWarningPoints) {
      signals.push(
        createSignal(
          "churn_distribution_drift",
          "warning",
          `Churn score distribution shifted since ${previousDate.toISOString().slice(0, 10)} (${averageProbabilityDelta >= 0 ? "+" : ""}${averageProbabilityDelta} pts average probability, ${highRiskShareDelta >= 0 ? "+" : ""}${highRiskShareDelta} pts high-risk share).`
        )
      );
    }
  }

  return finalizeModel({
    key: "churn",
    lastRunAt: latestDate,
    modelVersion: latestRun.find((row) => row.modelVersion)?.modelVersion ?? null,
    coveragePercent,
    sampleSize: current.sampleSize,
    metrics,
    signals,
    now,
  });
}

async function buildClvMonitor({ db, userId, totalCustomers, now }) {
  const { latestDate, latestRun, previousDate, previousRun } =
    await loadLatestRun(db, "cLVPrediction", userId, "predictionDate", {
      customerId: true,
      predictedValue: true,
      confidenceScore: true,
      modelVersion: true,
    });

  const current = summarizeClvRun(latestRun);
  const coveragePercent = percent(current.uniqueCustomers, totalCustomers);
  const signals = [coverageSignal(coveragePercent, MODEL_LABELS.clv)];

  if (
    current.averageConfidenceScore !== null &&
    current.averageConfidenceScore < MONITORING_THRESHOLDS.clvLowConfidence
  ) {
    signals.push(
      createSignal(
        "low_clv_confidence",
        "warning",
        `Average CLV confidence is ${current.averageConfidenceScore.toFixed(2)} (target ${MONITORING_THRESHOLDS.clvLowConfidence} or higher).`
      )
    );
  }

  const metrics = {
    customersEvaluated: current.sampleSize,
    totalPredictedValue: current.totalPredictedValue,
    averagePredictedValue: current.averagePredictedValue,
    averageConfidenceScore: current.averageConfidenceScore,
  };

  if (previousRun.length > 0) {
    const previous = summarizeClvRun(previousRun);
    const valueChangePercent =
      previous.averagePredictedValue > 0
        ? round(
            ((current.averagePredictedValue - previous.averagePredictedValue) /
              previous.averagePredictedValue) *
              100,
            1
          )
        : null;

    metrics.previousRunAt = toIso(previousDate);
    metrics.previousAveragePredictedValue = previous.averagePredictedValue;
    metrics.averageValueChangePercent = valueChangePercent;

    if (valueChangePercent !== null) {
      const absoluteChange = Math.abs(valueChangePercent);

      if (absoluteChange >= MONITORING_THRESHOLDS.clvDriftCriticalPercent) {
        signals.push(
          createSignal(
            "clv_value_drift",
            "critical",
            `Average predicted CLV shifted ${valueChangePercent >= 0 ? "+" : ""}${valueChangePercent}% since ${previousDate.toISOString().slice(0, 10)}.`
          )
        );
      } else if (absoluteChange >= MONITORING_THRESHOLDS.clvDriftWarningPercent) {
        signals.push(
          createSignal(
            "clv_value_drift",
            "warning",
            `Average predicted CLV shifted ${valueChangePercent >= 0 ? "+" : ""}${valueChangePercent}% since ${previousDate.toISOString().slice(0, 10)}.`
          )
        );
      }
    }
  }

  return finalizeModel({
    key: "clv",
    lastRunAt: latestDate,
    modelVersion: latestRun.find((row) => row.modelVersion)?.modelVersion ?? null,
    coveragePercent,
    sampleSize: current.sampleSize,
    metrics,
    signals,
    now,
  });
}

async function buildRecommendationsMonitor({
  db,
  userId,
  totalCustomers,
  now,
}) {
  const [count, averageAggregate, latest, algorithms, coveredCustomers] =
    await Promise.all([
      db.productRecommendation.count({ where: { userId } }),
      db.productRecommendation.aggregate({
        where: { userId },
        _avg: { score: true },
      }),
      db.productRecommendation.findFirst({
        where: { userId },
        orderBy: { generatedAt: "desc" },
        select: { generatedAt: true },
      }),
      db.productRecommendation.groupBy({
        by: ["algorithm"],
        where: { userId },
        _count: { _all: true },
      }),
      db.productRecommendation.findMany({
        where: { userId },
        distinct: ["customerId"],
        select: { customerId: true },
      }),
    ]);

  const coveragePercent = percent(coveredCustomers.length, totalCustomers);
  const sortedAlgorithms = [...algorithms].sort(
    (first, second) => second._count._all - first._count._all
  );
  const signals = [coverageSignal(coveragePercent, MODEL_LABELS.recommendations)];

  if (count > 0 && coveredCustomers.length === 0) {
    signals.push(
      createSignal(
        "recommendations_without_customers",
        "warning",
        "Recommendations exist but are not linked to any customer."
      )
    );
  }

  return finalizeModel({
    key: "recommendations",
    lastRunAt: latest?.generatedAt ?? null,
    modelVersion: null,
    coveragePercent,
    sampleSize: count,
    metrics: {
      recommendationCount: count,
      coveredCustomers: coveredCustomers.length,
      averageScore: roundNullable(averageAggregate._avg?.score, 3),
      algorithmCount: sortedAlgorithms.length,
      primaryAlgorithm: sortedAlgorithms[0]?.algorithm ?? null,
    },
    signals,
    now,
  });
}

async function buildMarketBasketMonitor({ db, userId, now }) {
  const latest = await db.marketBasketAnalysis.findFirst({
    where: { userId },
    orderBy: { generatedAt: "desc" },
    select: {
      algorithm: true,
      modelVersion: true,
      generatedAt: true,
      transactionCount: true,
      uniqueProductCount: true,
      frequentItemsetCount: true,
      associationRuleCount: true,
      averageConfidence: true,
      maximumLift: true,
    },
  });

  const signals = [];

  if (latest && latest.associationRuleCount === 0) {
    signals.push(
      createSignal(
        "no_association_rules",
        "warning",
        "Market basket analysis produced no association rules; review basket diversity and thresholds."
      )
    );
  }

  if (latest && latest.transactionCount === 0) {
    signals.push(
      createSignal(
        "no_basket_transactions",
        "warning",
        "Market basket analysis found no multi-item transactions to evaluate."
      )
    );
  }

  return finalizeModel({
    key: "marketBasket",
    lastRunAt: latest?.generatedAt ?? null,
    modelVersion: latest?.modelVersion ?? null,
    coveragePercent: null,
    sampleSize: latest?.transactionCount ?? 0,
    metrics: {
      algorithm: latest?.algorithm ?? null,
      transactionCount: latest?.transactionCount ?? 0,
      uniqueProductCount: latest?.uniqueProductCount ?? 0,
      frequentItemsetCount: latest?.frequentItemsetCount ?? 0,
      associationRuleCount: latest?.associationRuleCount ?? 0,
      averageConfidence: roundNullable(latest?.averageConfidence, 3),
      maximumLift: roundNullable(latest?.maximumLift, 3),
    },
    signals,
    now,
  });
}

async function buildForecastMonitor({ db, userId, now }) {
  const latest = await db.salesForecast.findFirst({
    where: { userId },
    orderBy: { generatedAt: "desc" },
    select: { generatedAt: true },
  });

  if (!latest) {
    return finalizeModel({
      key: "forecasting",
      lastRunAt: null,
      metrics: {
        horizonDays: 0,
        predictedRevenueTotal: 0,
        evaluationDays: null,
        wape: null,
        mape: null,
        mae: null,
        rmse: null,
        algorithm: null,
      },
      now,
    });
  }

  const rows = await db.salesForecast.findMany({
    where: { userId, generatedAt: latest.generatedAt },
    orderBy: { forecastDate: "asc" },
    select: {
      forecastDate: true,
      predictedRevenue: true,
      mae: true,
      rmse: true,
      mape: true,
      wape: true,
      smape: true,
      evaluationDays: true,
      algorithm: true,
      modelVersion: true,
    },
  });

  const firstValue = (field) => {
    const match = rows.find(
      (row) => row[field] !== null && row[field] !== undefined
    );

    return match ? toFiniteNumber(match[field]) : null;
  };

  const wape = firstValue("wape");
  const mape = firstValue("mape");
  const mae = firstValue("mae");
  const rmse = firstValue("rmse");
  const evaluationDays = firstValue("evaluationDays");
  const predictedRevenueTotal = round(
    rows.reduce((total, row) => total + toFiniteNumber(row.predictedRevenue), 0),
    2
  );

  const signals = [];

  if (wape !== null) {
    if (wape > MONITORING_THRESHOLDS.forecastWapeCriticalPercent) {
      signals.push(
        createSignal(
          "forecast_accuracy_degraded",
          "critical",
          `Forecast WAPE is ${wape.toFixed(2)}% (critical threshold ${MONITORING_THRESHOLDS.forecastWapeCriticalPercent}%).`
        )
      );
    } else if (wape > MONITORING_THRESHOLDS.forecastWapeWarningPercent) {
      signals.push(
        createSignal(
          "forecast_accuracy_degraded",
          "warning",
          `Forecast WAPE is ${wape.toFixed(2)}% (warning threshold ${MONITORING_THRESHOLDS.forecastWapeWarningPercent}%).`
        )
      );
    }
  }

  if (evaluationDays !== null) {
    if (evaluationDays < MONITORING_THRESHOLDS.forecastCriticalEvaluationDays) {
      signals.push(
        createSignal(
          "limited_forecast_evaluation",
          "critical",
          `Forecast evaluation uses only ${evaluationDays} days of backtesting data.`
        )
      );
    } else if (
      evaluationDays < MONITORING_THRESHOLDS.forecastLimitedEvaluationDays
    ) {
      signals.push(
        createSignal(
          "limited_forecast_evaluation",
          "warning",
          `Forecast evaluation uses ${evaluationDays} days of backtesting data (target ${MONITORING_THRESHOLDS.forecastLimitedEvaluationDays}+ days).`
        )
      );
    }
  }

  const firstForecastDate = rows[0]?.forecastDate ?? null;
  const lastForecastDate = rows[rows.length - 1]?.forecastDate ?? null;

  return finalizeModel({
    key: "forecasting",
    lastRunAt: rows[0]?.generatedAt ?? latest.generatedAt,
    modelVersion: rows.find((row) => row.modelVersion)?.modelVersion ?? null,
    coveragePercent: null,
    sampleSize: rows.length,
    metrics: {
      horizonDays: rows.length,
      predictedRevenueTotal,
      forecastStartDate: toDateKey(firstForecastDate),
      forecastEndDate: toDateKey(lastForecastDate),
      evaluationDays: evaluationDays === null ? null : Math.round(evaluationDays),
      wape,
      mape,
      mae,
      rmse,
      algorithm: rows.find((row) => row.algorithm)?.algorithm ?? null,
    },
    signals,
    now,
  });
}

/* =========================================================
   OVERVIEW
========================================================= */

function summarizeOverview(models) {
  const counts = {
    healthyModels: 0,
    warningModels: 0,
    criticalModels: 0,
    missingModels: 0,
  };
  const coverageValues = [];
  let staleModels = 0;
  let activeSignals = 0;

  for (const model of models) {
    if (model.status === "healthy") counts.healthyModels += 1;
    if (model.status === "warning") counts.warningModels += 1;
    if (model.status === "critical") counts.criticalModels += 1;
    if (model.status === "missing") counts.missingModels += 1;

    if (model.coveragePercent !== null && model.coveragePercent !== undefined) {
      coverageValues.push(model.coveragePercent);
    }

    if (
      model.signals.some((signal) =>
        ["stale_model", "stale_model_critical"].includes(signal.code)
      )
    ) {
      staleModels += 1;
    }

    activeSignals += model.signals.filter(
      (signal) => signal.severity !== "info"
    ).length;
  }

  const presentModels = models.length - counts.missingModels;
  let status = "healthy";

  if (presentModels <= 0) {
    status = "no_data";
  } else if (counts.criticalModels > 0) {
    status = "critical";
  } else if (counts.warningModels > 0 || counts.missingModels > 0) {
    status = "warning";
  }

  return {
    status,
    summary: {
      totalModels: models.length,
      ...counts,
      staleModels,
      activeSignals,
      averageCoveragePercent: roundNullable(mean(coverageValues), 1),
    },
  };
}

export async function buildModelMonitoringOverview({
  userId,
  now = new Date(),
  db = prisma,
}) {
  if (!userId) {
    throw new Error("userId is required.");
  }

  const [
    activeDataset,
    totalCustomers,
    totalProducts,
    totalOrders,
    completedOrders,
    latestCompletedOrder,
  ] = await Promise.all([
    db.dataset.findFirst({
      where: { userId, status: "completed" },
      orderBy: { uploadedAt: "desc" },
      select: {
        id: true,
        name: true,
        originalName: true,
        status: true,
        rowCount: true,
        uploadedAt: true,
        updatedAt: true,
      },
    }),
    db.customer.count({ where: { userId } }),
    db.product.count({ where: { userId } }),
    db.order.count({ where: { userId } }),
    db.order.count({ where: { userId, status: "completed" } }),
    db.order.findFirst({
      where: { userId, status: "completed" },
      orderBy: { orderDate: "desc" },
      select: { orderDate: true },
    }),
  ]);

  let revenueDriftOrders = [];

  if (latestCompletedOrder) {
    const anchorDay = startOfUtcDay(latestCompletedOrder.orderDate);
    const rangeStart = addUtcDays(
      anchorDay,
      -(
        MONITORING_THRESHOLDS.revenueDriftWindowDays * 2 - 1
      )
    );
    const rangeEnd = addUtcDays(anchorDay, 1);

    revenueDriftOrders = await db.order.findMany({
      where: {
        userId,
        status: "completed",
        orderDate: { gte: rangeStart, lt: rangeEnd },
      },
      select: { orderDate: true, totalAmount: true },
      orderBy: { orderDate: "asc" },
    });
  }

  const modelContext = { db, userId, totalCustomers, now };

  const [
    segmentation,
    churn,
    clv,
    recommendations,
    marketBasket,
    forecasting,
  ] = await Promise.all([
    buildSegmentationMonitor(modelContext),
    buildChurnMonitor(modelContext),
    buildClvMonitor(modelContext),
    buildRecommendationsMonitor(modelContext),
    buildMarketBasketMonitor(modelContext),
    buildForecastMonitor(modelContext),
  ]);

  const models = [
    segmentation,
    churn,
    clv,
    recommendations,
    marketBasket,
    forecasting,
  ];
  const { status, summary } = summarizeOverview(models);
  const drift = calculateRevenueDrift(revenueDriftOrders);

  return {
    generatedAt: now.toISOString(),
    status,
    summary,
    dataset: {
      active: activeDataset
        ? {
            id: activeDataset.id,
            name: activeDataset.name,
            originalName: activeDataset.originalName,
            status: activeDataset.status,
            rowCount: activeDataset.rowCount,
            uploadedAt: toIso(activeDataset.uploadedAt),
            updatedAt: toIso(activeDataset.updatedAt),
          }
        : null,
      customers: totalCustomers,
      products: totalProducts,
      orders: totalOrders,
      completedOrders,
      latestOrderAt: toIso(latestCompletedOrder?.orderDate),
    },
    drift,
    models,
  };
}
