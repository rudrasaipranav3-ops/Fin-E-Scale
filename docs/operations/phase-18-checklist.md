# Phase 18 - Extended Forecast Display History Checklist

Started 2026-12-23. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, forecasting, testing, and phase status overview
- [`docs/operations/phase-17-checklist.md`](./phase-17-checklist.md) - prior forecast historical series record that identified this follow-up
- [`docs/operations/model-monitoring.md`](./model-monitoring.md) - model monitoring and persisted forecast context

---

## 18A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Backend display/model separation | Done | `backend/src/controllers/analytics.controller.js` defines separate `FORECAST_MODEL_HISTORY_LOOKBACK_DAYS = 90` and `FORECAST_DISPLAY_HISTORY_LOOKBACK_DAYS = 365` windows. `runSalesForecast` queries completed orders across the 365-day display window ending today, filters the subset inside the 90-day model window for data quality, ML input, insights, and explainability, and builds the continuous daily historical response from the display orders. Historical `points` cover the 365-day display window, `historyPoints` reports that display count, and the new `modelHistoryPoints` reports the fixed 90-day model input count |
| Model behavior unchanged | Done | The ML prediction request still receives exactly the continuous 90-day model history; older display-only orders are excluded from the ML payload and from data-quality, insight, and explainability inputs. No Prisma migration, model-training change, or forecast persistence change |
| Frontend response types and copy | Done | `frontend/src/types/forecast.ts` and `frontend/src/app/dashboard/page.tsx` expose `modelHistoryPoints` alongside `historyPoints`; the historical revenue card copy clarifies that the overview covers up to 365 days while the model uses the latest 90 days, and the empty-state label no longer implies all displayed history feeds the pipeline. The existing `filterHistoricalSeries` utility now has enough returned history to honor **Last 180 Days** and **All History** |
| Backend forecast-run tests | Done | `backend/tests/api.test.js` extends the `"sales forecast run"` suite with deterministic orders 250 days ago (inside the display cap, outside the model window) and 400 days ago (outside the display cap). It verifies 365 contiguous UTC display points, observed revenue for the older within-cap order, exclusion of the beyond-cap order, `historyPoints: 365`, `modelHistoryPoints: 90`, a 90-day ML history payload that excludes the display-only order, forecast point mapping, and persisted forecast replacement |
| Frontend unit tests | Done | `frontend/src/utils/forecast-series.test.ts` adds a 365-point extended series test verifying **Last 180 Days** returns the most recent 180 points and **All History** returns all 365 available points |
| Full-stack preference E2E | Done | `frontend/e2e-fullstack/preferences.spec.ts` verifies **Last 180 Days** renders 10 displayed rows of 180, **All History** renders 10 displayed rows of 365, and the existing **Last 90 Days**, **Last 7 Days**, and fallback 30-day assertions continue to pass alongside the historical chart legend |
| Documentation | Done | `README.md` dashboard preference, forecast endpoint, testing, and phase status updates; this checklist |

---

## 18B. Local Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 55/55 pass, including the extended display-history/model-window forecast-run test |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 31/31 pass (forecast 17, dashboard preferences 7, forecast series 7) |
| Frontend production build (`npm run build`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`) | 26/26 pass in one run: accessibility 4/4, admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 4/4, preferences 2/2. Preferences coverage verified **Last 180 Days** (180 rows) and **All History** (365 rows) alongside 90, 7, and fallback 30-day views |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The changes are inside the Forecasting tab while visual snapshots capture the default dashboard overview, command palette, and customer drawer, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` restored after dev-server auto-modification; generated Playwright artifacts removed; `recommendation-log.json` remains untouched and untracked |

---

## 18C. Release Verification

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `59be5a7ed275f80948e8b6c65b2143308a396268` (`feat: apply Phase 18 extended forecast history`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `59be5a7` - run `51266464901`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51266464833` on `59be5a7` |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `59be5a7ed275f80948e8b6c65b2143308a396268`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated settings/forecast protection | `GET /api/settings` and `POST /api/analytics/forecasting/run` returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51267369197` on `59be5a7` |
| Production manual uptime workflow | Success - run `51267374814` on `59be5a7` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51231592191` and scheduled smoke success `51070278540` on `95da2cc` (latest scheduled runs available) |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 18D. Deferred / Follow-ups Carried Forward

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
- Phase 17 follow-up resolved: the **Last 180 Days** and **All History**
  filters now use up to 365 display days while the model input remains fixed
  at the latest 90 days.
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
