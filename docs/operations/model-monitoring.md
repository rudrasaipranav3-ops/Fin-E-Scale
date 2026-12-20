# Automated Model Monitoring and Drift Signals

Fin E-Scale exposes a read-only, user-scoped model monitoring view computed on
demand from existing persisted ML outputs, the active dataset, and recent
completed orders. Phase 10 adds no database schema migration, no external
credentials, and no background scheduler. Phase 11 adds an authenticated,
on-demand alert sync that turns active monitoring signals into deduplicated
in-app notifications, also with no schema migration, scheduler, or external
delivery. Phase 12 adds an admin-only, read-only aggregate view across accounts
that returns counts only and no per-user or customer records.

Related documents:

- [`phase-10-checklist.md`](./phase-10-checklist.md) — monitoring implementation and verification record
- [`phase-11-checklist.md`](./phase-11-checklist.md) — alert sync implementation and verification record
- [`phase-12-checklist.md`](./phase-12-checklist.md) — admin aggregate platform monitoring record
- [`monitoring.md`](./monitoring.md) — production observability (Sentry, readiness, uptime, smoke)
- [`../security/rbac.md`](../security/rbac.md) — role policy and admin endpoint scoping

---

## Endpoint

```http
GET  /api/monitoring/overview
POST /api/monitoring/alerts
```

Implementation:

- `backend/src/routes/monitoring.routes.js` — requires `authenticate` for every route
- `backend/src/controllers/monitoring.controller.js` — `getMonitoringOverview` and `syncMonitoringAlerts` return `{ success: true, data }` or a safe `500`
- `backend/src/services/model-monitoring.service.js` — thresholds, revenue drift calculation, and overview builder
- `backend/src/services/monitoring-alert.service.js` — maps active signals to deduplicated in-app notifications while respecting alert preferences

Access rules (both endpoints):

- Unauthenticated requests receive `401` with `{ success: false, authenticated: false }`.
- Every query is scoped to `req.user.id`. Users only see or create their own
  datasets, model outputs, orders, settings, and notifications; an admin
  account without its own datasets receives a `no_data` overview and creates no
  alerts rather than accessing another user's data.
- Responses and notifications contain no user email, credentials, or cross-user
  records.

Overview response shape:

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

## In-App Alert Sync

`POST /api/monitoring/alerts` recomputes the overview for the authenticated
user, maps active `warning`/`critical` model signals and a `warning`/`critical`
revenue drift result to in-app `Notification` rows, and returns a summary:

```json
{
  "success": true,
  "data": {
    "generatedAt": "2026-12-20T00:00:00.000Z",
    "status": "warning | critical | healthy | no_data",
    "evaluatedSignals": 4,
    "createdCount": 1,
    "skippedCount": 2,
    "suppressedCount": 1,
    "created": [],
    "skipped": [],
    "suppressed": []
  }
}
```

- `evaluatedSignals` is the number of active candidate alerts
  (`created + skipped + suppressed`).
- `created` contains normalized notifications inserted by this request;
  `skipped` contains existing matching notifications that were not duplicated;
  `suppressed` lists signals muted by settings as
  `{ model, code, severity, preference }`.
- A `no_data` overview produces zero evaluated signals and creates nothing.
- `healthy`/`info` signals are ignored; only active warnings and criticals
  become notifications.

Notifications use `type = "monitoring"`, priority `high` for critical signals
and `medium` for warnings, and a title prefixed `Critical: ` or `Warning: `.
Model alerts are titled `<severity>: <Model Label> — <signal title>`;
revenue drift is titled `<severity>: Revenue drift detected`. `relatedDate` is
the model's latest run date (UTC date) or the recent revenue-window end date,
and `relatedMetric` is `monitoring:<model>:<signal>:<severity>` or
`monitoring:revenue_drift:revenue_drift:<status>`.

Existing per-category alert preferences are respected:

| Preference | Controls |
| --- | --- |
| `forecastAlerts` | Forecasting signals and revenue drift |
| `riskAlerts` | Segmentation, churn, CLV, and market basket signals |
| `recommendationAlerts` | Recommendation signals |

Missing settings or missing fields default to enabled. Repeat requests are
deduplicated per user, type, title, metric, and related date using the same
PostgreSQL transaction advisory-lock pattern as forecast notifications, so
concurrent or repeated checks do not create duplicate active alerts. A new
run date or an escalation from warning to critical can create a new alert.
No email, webhook, or other external delivery occurs.

---

## Admin Aggregate Platform Monitoring

Administrators have a separate read-only endpoint that summarizes monitoring
health across all accounts without exposing account-level detail:

```http
GET /api/admin/monitoring/overview
```

Implementation:

- `backend/src/routes/admin.routes.js` — requires `authenticate` and `requireAdmin`
- `backend/src/controllers/admin.controller.js` — `getAdminMonitoringOverview` returns `{ success: true, data }` or a safe `500`
- `backend/src/services/admin-monitoring.service.js` — `buildAdminMonitoringOverview` loads user IDs, recomputes each account's overview with `buildModelMonitoringOverview` in small batches, and reduces the results immediately to counts

Access rules:

- Unauthenticated requests receive `401`; authenticated non-admin users receive `403` with `"Admin access required."`.
- No user identifiers, names, emails, dataset/customer records, raw signal
  messages, or per-account rows leave the service.

Response shape:

```json
{
  "success": true,
  "data": {
    "generatedAt": "2026-12-20T00:00:00.000Z",
    "accounts": {
      "total": 2,
      "healthy": 0,
      "warning": 1,
      "critical": 0,
      "noData": 1
    },
    "models": {
      "total": 12,
      "healthy": 1,
      "warning": 4,
      "critical": 1,
      "missing": 6
    },
    "signals": {
      "active": 5,
      "warning": 4,
      "critical": 1
    },
    "revenueDrift": {
      "healthy": 0,
      "warning": 0,
      "critical": 1,
      "insufficientData": 1
    },
    "notifications": {
      "total": 0,
      "unread": 0
    }
  }
}
```

- `accounts` classifies each account overview as `healthy`, `warning`,
  `critical`, or `noData`; counts always sum to `accounts.total`.
- `models` counts every tracked model across accounts, including `missing` models
  whose `model_not_run` warning is reflected in `signals`.
- `signals` counts active warning/critical model signals only; `info` signals are
  excluded.
- `revenueDrift` classifies each account's revenue-window comparison, including
  `insufficientData` accounts.
- `notifications` counts existing `monitoring` notifications and unread ones
  across all accounts.
- The endpoint is read-only: it never creates alerts, notifications, datasets,
  model outputs, or audit records.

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

- Header with evaluation timestamp, active dataset summary, a **Refresh**
  control that re-fetches the overview, and a **Check alerts** control
  (`aria-label="Check alerts for model health signals"`) that calls
  `POST /api/monitoring/alerts`
- An inline `role="status"`/`role="alert"` result for alert checks showing new,
  skipped, and preference-muted counts
- Loading (`role="status"`), error (`role="alert"`), and empty-state messaging
- Summary cards for overall health, models reporting, active signals, and
  average coverage
- Revenue drift panel with window dates, order counts, threshold context, and
  the service message
- Per-model cards with status badge, version, freshness, sample size, coverage,
  module highlights, and severity-styled signals

After an alert check, the dashboard reloads notifications so the header bell,
unread badge, and notification dropdown reflect new monitoring alerts. The
dropdown renders type-specific icons, supports server-side filtering and
pagination (including a **Monitoring** filter), and describes model health
alerts in its header and empty-state copy. See
[`notifications.md`](./notifications.md) for the notification-center API and
behavior. Settings descriptions note which model signals each alert toggle
controls.

Administrators also see a **Platform Monitoring** card in
`frontend/src/app/settings/page.tsx` backed by
`GET /api/admin/monitoring/overview`. It shows the aggregate account, model,
active-signal, revenue-drift, and monitoring-alert counts with a manual
**Refresh** control. Standard users do not receive the card, and the endpoint
returns only aggregate counts; it never exposes account names, emails, dataset
records, customer data, or signal messages.

Expired sessions (`401`/`403`) delegate to the dashboard session handler. The
overview, refresh, and model outputs remain read-only and never trigger model
runs; only the explicit alert check inserts `Notification` rows.

---

## Operational Boundaries

- Monitoring overviews are computed on request and remain read-only.
- Alert evaluation is explicit in-app sync (`POST /api/monitoring/alerts`);
  there is no scheduled evaluation job, automatic trigger, email/webhook
  delivery, per-account cross-user monitoring detail, per-user threshold
  override, or automated retraining. Administrators only receive aggregate
  counts through `GET /api/admin/monitoring/overview`; per-account cross-user
  drill-down remains future work.
- Alert sync never trains or retrains models; it recomputes monitoring signals
  and persists deduplicated in-app notifications only.
- Admin aggregate monitoring never writes monitoring data; it recomputes
  overviews in memory and returns counts only.
- Platform health (Sentry, readiness probes, uptime, smoke checks) remains
  documented separately in [`monitoring.md`](./monitoring.md).
