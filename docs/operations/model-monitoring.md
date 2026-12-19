# Automated Model Monitoring and Drift Signals

Fin E-Scale exposes a read-only, user-scoped model monitoring view computed on
demand from existing persisted ML outputs, the active dataset, and recent
completed orders. Phase 10 adds no database schema migration, no external
credentials, and no background scheduler.

Related documents:

- [`phase-10-checklist.md`](./phase-10-checklist.md) — implementation and verification record
- [`monitoring.md`](./monitoring.md) — production observability (Sentry, readiness, uptime, smoke)
- [`../security/rbac.md`](../security/rbac.md) — role policy and admin endpoint scoping

---

## Endpoint

```http
GET /api/monitoring/overview
```

Implementation:

- `backend/src/routes/monitoring.routes.js` — requires `authenticate` for every route
- `backend/src/controllers/monitoring.controller.js` — returns `{ success: true, data }` or a safe `500`
- `backend/src/services/model-monitoring.service.js` — thresholds, revenue drift calculation, and overview builder

Access rules:

- Unauthenticated requests receive `401` with `{ success: false, authenticated: false }`.
- Every query is scoped to `req.user.id`. Users only see their own datasets,
  model outputs, and orders; an admin account without its own datasets receives
  a `no_data` overview rather than another user's data.
- The response contains no user email, credentials, or cross-user records.

Response shape:

```json
{
  "success": true,
  "data": {
    "generatedAt": "2026-12-19T00:00:00.000Z",
    "status": "healthy | warning | critical | no_data",
    "summary": {
      "totalModels": 6,
      "healthyModels": 0,
      "warningModels": 0,
      "criticalModels": 0,
      "missingModels": 0,
      "staleModels": 0,
      "activeSignals": 0,
      "averageCoveragePercent": null
    },
    "dataset": {
      "active": null,
      "customers": 0,
      "products": 0,
      "orders": 0,
      "completedOrders": 0,
      "latestOrderAt": null
    },
    "drift": {},
    "models": []
  }
}
```

Overview semantics:

- `status` is `no_data` when no model has persisted output, `critical` when any
  model is critical, `warning` when any model is warning or missing, and
  `healthy` otherwise.
- `averageCoveragePercent` averages non-null coverage values (segmentation,
  churn, CLV, recommendations); market basket and forecasting have no
  customer-level coverage (`null`).
- `activeSignals` counts signals whose severity is not `info`.
- `staleModels` counts models carrying a `stale_model` or `stale_model_critical`
  signal.
- The active dataset is the latest `Dataset` with `status = "completed"` for the
  user, ordered by `uploadedAt`. Counts and order windows are scoped to the user.

---

## Tracked Models

Each model reports `key`, `label`, `status` (`healthy`, `warning`, `critical`,
or `missing`), `lastRunAt`, `ageDays`, `modelVersion`, `coveragePercent`,
`sampleSize`, module `metrics`, and `signals`. Freshness is measured against the
current evaluation time; missing outputs produce a `model_not_run` warning and
status `missing`.

| Key | Source (latest run) | Freshness field | Coverage | Metrics |
| --- | --- | --- | --- | --- |
| `segmentation` | `CustomerSegment` rows sharing the latest timestamp | `createdAt` | Unique `customerId` / total customers | `customerCount`, `coveredCustomers`, `clusterCount`, `averageScore` |
| `churn` | `ChurnPrediction` rows sharing the latest timestamp, with prior distinct run when present | `predictionDate` | Unique `customerId` / total customers | `customersEvaluated`, `averageChurnProbability`, `predictedChurnRate`, `highRiskShare`, high/medium/low risk counts; optional previous-run metrics and point deltas |
| `clv` | `cLVPrediction` rows sharing the latest timestamp, with prior distinct run when present | `predictionDate` | Unique `customerId` / total customers | `customersEvaluated`, `totalPredictedValue`, `averagePredictedValue`, `averageConfidenceScore`; optional previous-run average and percent change |
| `recommendations` | Persisted `ProductRecommendation` rows for the user | Latest `generatedAt` | Unique `customerId` / total customers | `recommendationCount`, `coveredCustomers`, `averageScore`, `algorithmCount`, `primaryAlgorithm` |
| `marketBasket` | Latest `MarketBasketAnalysis` row | `generatedAt` | `null` | `algorithm`, `transactionCount`, `uniqueProductCount`, `frequentItemsetCount`, `associationRuleCount`, `averageConfidence`, `maximumLift` |
| `forecasting` | `SalesForecast` rows sharing the latest `generatedAt` | `generatedAt` | `null` | `horizonDays`, `predictedRevenueTotal`, `forecastStartDate`, `forecastEndDate`, `evaluationDays`, `wape`, `mape`, `mae`, `rmse`, `algorithm` |

Customer-level models resolve the latest distinct run timestamp and, for churn
and CLV, the immediately preceding distinct run timestamp to compute drift.
Forecasting metrics are read from the persisted V4.1 forecast rows
(`modelVersion` such as `v4.1`); monitoring does not retrain or alter them.

---

## Thresholds

Defined in `MONITORING_THRESHOLDS` in
`backend/src/services/model-monitoring.service.js`:

| Threshold | Default | Meaning |
| --- | --- | --- |
| `staleWarningDays` | `14` | Model age above 14 days emits a warning |
| `staleCriticalDays` | `30` | Model age above 30 days emits a critical signal |
| `lowCoveragePercent` | `80` | Customer coverage below 80% emits a warning |
| `criticalCoveragePercent` | `50` | Customer coverage below 50% emits a critical signal |
| `highChurnSharePercent` | `50` | High-risk share at or above 50% emits a warning |
| `churnDriftWarningPoints` | `20` | Churn distribution shift of at least 20 points emits a warning |
| `churnDriftCriticalPoints` | `40` | Churn distribution shift of at least 40 points is critical |
| `clvLowConfidence` | `0.5` | Average CLV confidence below 0.5 emits a warning |
| `clvDriftWarningPercent` | `40` | Average predicted CLV shift of at least 40% emits a warning |
| `clvDriftCriticalPercent` | `75` | Average predicted CLV shift of at least 75% is critical |
| `forecastWapeWarningPercent` | `25` | Forecast WAPE above 25% emits a warning |
| `forecastWapeCriticalPercent` | `50` | Forecast WAPE above 50% is critical |
| `forecastLimitedEvaluationDays` | `14` | Backtest window below 14 days emits a warning |
| `forecastCriticalEvaluationDays` | `7` | Backtest window below 7 days is critical |
| `revenueDriftWindowDays` | `28` | Comparison window length for revenue drift |
| `revenueDriftWarningPercent` | `40` | Absolute revenue shift of at least 40% emits a warning |
| `revenueDriftCriticalPercent` | `75` | Absolute revenue shift of at least 75% is critical |

---

## Signal Catalog

| Signal code | Severity | Trigger |
| --- | --- | --- |
| `model_not_run` | warning | No persisted rows for the model; model status becomes `missing` |
| `stale_model` | warning | Model age is greater than 14 days (and not over 30 days) |
| `stale_model_critical` | critical | Model age is greater than 30 days |
| `partial_customer_coverage` | warning | Coverage is below 80% and at least 50% |
| `low_customer_coverage` | critical | Coverage is below 50% |
| `single_segment` | warning | Segmentation produced results with fewer than two clusters |
| `high_churn_risk_concentration` | warning | High-risk share is at least 50% |
| `churn_distribution_drift` | warning / critical | Largest shift between latest and previous run is at least 20 / 40 points |
| `low_clv_confidence` | warning | Average CLV confidence is below 0.5 |
| `clv_value_drift` | warning / critical | Average predicted CLV changed by at least 40% / 75% versus the previous run |
| `recommendations_without_customers` | warning | Recommendation rows exist without a linked customer |
| `no_association_rules` | warning | Latest market basket analysis has zero association rules |
| `no_basket_transactions` | warning | Latest market basket analysis has zero transactions |
| `forecast_accuracy_degraded` | warning / critical | Persisted forecast WAPE is above 25% / 50% |
| `limited_forecast_evaluation` | warning / critical | Persisted forecast evaluation window is below 14 / 7 days |

Churn drift points are the larger of the average-probability point change
(`averageChurnProbability × 100`) and the high-risk share point change between
runs. CLV drift is the percent change in average predicted value.

---

## Revenue Drift Signal

`calculateRevenueDrift` compares two consecutive 28-day windows anchored on the
latest completed order date (UTC day) rather than the current calendar date.
This keeps historical or imported datasets comparable instead of aging into an
empty "recent" window.

- `recent`: the 28-day window ending on the latest completed order date.
- `baseline`: the preceding 28-day window.
- Windows include orders with `status = "completed"` within the date range.
- `revenueChangePercent` and `orderChangePercent` are rounded to 1 decimal;
  revenues are rounded to 2 decimals.
- Status is `critical` when `|revenueChangePercent| >= 75`, `warning` when
  `>= 40`, and `healthy` otherwise.
- Direction is `increasing` above 5%, `decreasing` below -5%, and `stable`
  otherwise.
- If no completed orders exist, neither window has orders, or baseline revenue
  is zero, the result is `insufficient_data` with `null` percent changes and a
  human-readable `message`.

---

## Frontend

`frontend/src/components/dashboard/ModelMonitoringModule.tsx` renders the
**Model Monitoring** dashboard tab (sidebar id `monitoring`, deep link
`/dashboard?tab=monitoring`). It includes:

- Header with evaluation timestamp, active dataset summary, and a **Refresh**
  control that re-fetches the overview
- Loading (`role="status"`), error (`role="alert"`), and empty-state messaging
- Summary cards for overall health, models reporting, active signals, and
  average coverage
- Revenue drift panel with window dates, order counts, threshold context, and
  the service message
- Per-model cards with status badge, version, freshness, sample size, coverage,
  module highlights, and severity-styled signals

Expired sessions (`401`/`403`) delegate to the dashboard session handler. The
panel is read-only and does not trigger model runs.

---

## Operational Boundaries

- Monitoring is computed on request; there is no scheduled evaluation job,
  notification fan-out, or external alert delivery. Those remain future work.
- It never retrains models or writes data.
- Platform health (Sentry, readiness probes, uptime, smoke checks) remains
  documented separately in [`monitoring.md`](./monitoring.md).
