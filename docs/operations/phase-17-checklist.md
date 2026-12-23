# Phase 17 - Forecast Historical Series Checklist

Started 2026-12-23. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, forecasting, testing, and phase status overview
- [`docs/operations/phase-16-checklist.md`](./phase-16-checklist.md) - prior saved dashboard preferences record that identified this follow-up
- [`docs/operations/model-monitoring.md`](./model-monitoring.md) - model monitoring and persisted forecast context

---

## 17A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Combined forecast run response | Done | `backend/src/controllers/analytics.controller.js` `runSalesForecast` returns the continuous 90-day history used by the forecasting pipeline followed by the persisted forecast points in `data.points`. Historical points include `period`, `historicalRevenue`, `observed` (`true` only when completed orders existed on that UTC date), and null forecast fields; forecast points include `historicalRevenue: null`, `observed: false`, and the existing predicted revenue, orders, AOV, and confidence-bound fields. `historyPoints` remains the historical point count and `forecastCount` remains the predicted-day count. Verbose per-request debug logging of the daily history, ML input, and raw ML response was removed |
| Dashboard forecasting response parity | Done | `backend/src/controllers/dashboard.controller.js` adds the same `observed` flag to `GET /api/dashboard/forecasting` historical and forecast points so both endpoints expose a consistent combined point shape |
| Frontend series utility | Done | `frontend/src/utils/forecast-series.ts` adds pure `splitForecastSeries` (separates predicted and historical series while preserving zero-revenue days) and `filterHistoricalSeries` (applies `7`, `30`, `90`, `180`, and `all` date-range filters to the available history) |
| Dashboard historical table | Done | `frontend/src/app/dashboard/page.tsx` uses the shared series utility to populate historical rows from the combined forecast response, keeps 10-row pagination, shows an **Observed** or **No orders** status per day, and updates the empty-state copy to explain that no historical revenue was recorded for the selected period. The saved Phase 16 date range now filters populated historical rows rather than only selecting the control |
| Revenue forecast chart | Done | `frontend/src/components/forecast/RevenueForecastChart.tsx` renders observed historical revenue alongside predicted revenue and confidence bounds, labels the series in the legend and tooltip, updates the subtitle, and computes the **Forecast Days** summary, highest prediction, and lowest prediction from predicted points only so combined history does not inflate the count |
| Backend forecast-run tests | Done | `backend/tests/api.test.js` adds a `"sales forecast run"` suite with a deterministic mocked ML response verifying 90 continuous UTC historical dates, observed flags and revenues computed from seeded completed orders, combined point counts against `historyPoints`/`forecastCount`, forecast point field mapping, the ML request history payload, persisted forecast replacement, and the returned model version |
| Frontend unit tests | Done | `frontend/src/utils/forecast-series.test.ts`: 6 tests cover combined series splitting, empty/missing input, zero-revenue observed days, day-range and **All History** filtering, and missing series filtering |
| Full-stack preference E2E | Done | `frontend/e2e-fullstack/preferences.spec.ts` verifies the **Historical Revenue** chart legend, that **Forecast Days** remains `60` despite the combined series, and the populated table after the saved `90d` preference loads; it filters 90 days to 10 displayed rows across pages, switches to **Last 7 Days** and verifies 7 rows, returns to **Last 90 Days**, and verifies the default fallback renders populated 30-day historical rows (10 displayed of 30 total) |
| No schema or pipeline changes | Done | No Prisma migration or model-training change; the response reuses the existing 90-day lookback series and persisted forecast rows |
| Documentation | Done | `README.md` forecasting, forecast endpoint, frontend/backend testing, forecast validation, and Phase 17 status updates; this checklist |

---

## 17B. Local Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 55/55 pass, including the new combined historical/forecast forecast-run suite |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 30/30 pass (forecast 17, dashboard preferences 7, forecast series 6) |
| Frontend production build (`npm run build`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`) | 26/26 pass in one run: accessibility 4/4, admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 4/4, preferences 2/2 |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The chart/table changes are inside the Forecasting tab while visual snapshots capture the default dashboard overview, command palette, and customer drawer, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` restored after dev-server auto-modification; generated Playwright artifacts removed; `recommendation-log.json` remains untouched and untracked |

---

## 17C. Release Verification

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `5a9ee1bffd91fc2360e8c822f8573749ab1d141f` (`feat: apply Phase 17 forecast historical series`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `5a9ee1b` - run `51256618690`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51256618698` on `5a9ee1b` |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `5a9ee1bffd91fc2360e8c822f8573749ab1d141f`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated settings/forecast protection | `GET /api/settings` and `POST /api/analytics/forecasting/run` returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51258895517` on `5a9ee1b` |
| Production manual uptime workflow | Success - run `51257556106` on `5a9ee1b` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51231592191` and scheduled smoke success `51070278540` on `95da2cc` (latest scheduled runs available) |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 17D. Deferred / Follow-ups Carried Forward

- **Urgent (from Phase 8):** rotate the production Prisma Postgres credentials
  exposed in git history and update Vercel, local, and backup secrets
  (`docs/security/secret-management.md`).
- Phase 8 external items remain credential/provider-gated: Sentry DSN and
  source-map verification, `ALERT_WEBHOOK_URL`, Prisma Postgres backup/PITR
  verification, and the long-term object-storage backup adapter.
- Phase 9 future enhancements: database-level role constraint/enum, audit-log
  UI (requires a new `AuditLog` table/migration), admin-initiated account
  suspension/deletion, and self-service admin request workflow.
- Phase 11 future enhancements: scheduled/automatic monitoring alert
  evaluation, email/webhook delivery for model health alerts (provider/secret
  gated), and automated retraining triggers.
- Phase 12 future enhancements: per-account cross-user monitoring drill-down
  (the admin view is intentionally counts-only), pagination/filtering if the
  aggregate endpoint needs to scale to large account counts, and historical
  trend/audit snapshots of platform monitoring health.
- Phase 13 future enhancements: configurable retention/archival or scheduled
  cleanup (clear-read is currently user-initiated and irreversible) and
  customizable page size.
- Phase 14/15 future enhancements: dedicated full-text/trigram indexing for
  search if per-user notification volume grows substantially, email/webhook
  delivery channels (currently in-app only), and notification retention/archival.
- Phase 17 future enhancement: the returned historical series remains bounded
  by the 90-day forecast lookback, so the `180`-day and **All History** filters
  show up to 90 days; extending the lookback beyond 90 days is deferred.
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
