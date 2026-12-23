# Phase 16 - Dashboard Preferences Checklist

Started 2026-12-22. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, forecasting, testing, and phase status overview
- [`docs/operations/phase-15-checklist.md`](./phase-15-checklist.md) - prior notification priority/date filters and alert-preference enforcement record
- [`docs/operations/notifications.md`](./notifications.md) - notification alert preferences that share `UserSettings`

---

## 16A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Preference normalization utility | Done | `frontend/src/utils/dashboard-preferences.ts`: allowed horizons `7`/`14`/`30`/`60`/`90`, date ranges `7d`/`30d`/`90d`/`180d`, densities `comfortable`/`compact`; backend defaults `30`/`30d`/`comfortable`; per-field normalization accepts numeric or numeric-string horizons and falls back individually for invalid or missing values |
| Dashboard startup preference load | Done | `frontend/src/app/dashboard/page.tsx`: loads `GET /api/settings` after `/api/auth/me` succeeds, uses request-id/active staleness guards, triggers session expiry on `401`, logs non-OK responses, and falls back to defaults on request failure or invalid payloads; the dashboard waits for preferences before rendering modules so `ForecastingModule` initializes with the saved values |
| Density application | Done | Root dashboard `<main>` exposes `data-dashboard-density`; scoped CSS applies reduced `.print-report` padding, `.dashboard-card` padding, and `mt-6`/`mt-8`/`gap-6`/`space-y-6` spacing only under `[data-dashboard-density="compact"]`, leaving comfortable layout and existing Linux visual baselines unchanged |
| Forecast horizon defaults | Done | `ForecastingModule` initializes its horizon from `defaultForecastHorizon` (backend default `30`), sends `{ horizon: defaultForecastHorizon }` on the initial `POST /api/analytics/forecasting/run`, and renders horizon options from the shared `7`/`14`/`30`/`60`/`90` list (adds the previously missing `60`-day option) |
| Historical date-range defaults | Done | `ForecastingModule` initializes its history filter from `getHistoryFilterForDateRange(defaultDateRange)` and renders `7`/`30`/`90`/`180` day buttons plus **All History** from the shared option list, with `aria-pressed` reflecting the active range. The saved range initializes and aligns this filter control; the existing forecasting run response still returns forecast points plus a historical point count, so historical revenue rows remain subject to that payload (pre-existing behavior unchanged) |
| Backend settings validation tests | Done | `backend/tests/api.test.js`: `"loads and persists user settings"` now verifies default `defaultForecastHorizon`/`defaultDateRange`, persists `60`/`180d` alongside compact density, and asserts safe `400` responses for invalid horizon (`45`), date range (`60d`), and density (`cozy`) |
| Frontend unit tests | Done | `frontend/src/utils/dashboard-preferences.test.ts`: 7 tests cover backend-matching defaults, all mapping values and history options, valid saved values, numeric-string horizon, missing/null/non-object fallback, and per-field invalid-value fallback |
| Full-stack preference E2E | Done | `frontend/e2e-fullstack/preferences.spec.ts`: saves `60` days, `90d`, and `compact` through the Settings UI, reloads the dashboard, verifies `data-dashboard-density="compact"` and compact spacing (`20px` content padding, `16px` card padding), verifies the initial forecast request body `{ horizon: 60 }`, selector value and `60-day horizon`, active **Last 90 Days** filter, **Last 180 Days** visibility, and removal of the old **Last 60 Days** option; a second test intercepts `GET /api/settings` with `500` and verifies default `comfortable` density, initial request `{ horizon: 30 }`, and active **Last 30 Days** filter |
| No schema or external delivery changes | Done | Reuses the existing `UserSettings` columns and `GET`/`PATCH /api/settings` contract; no Prisma migration, scheduler, email/webhook delivery, or forecasting pipeline change |
| Documentation | Done | `README.md` feature, forecasting, settings API, full-stack testing, backend testing, and Phase 16 status updates; this checklist |

---

## 16B. Local Verification (2026-12-22)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 54/54 pass, including extended settings persistence/validation assertions |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 24/24 pass (forecast 17, dashboard preferences 7) |
| Frontend production build (`npm run build`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`) | 26/26 pass in one run: accessibility 4/4, admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 4/4, preferences 2/2 |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. Seeded fixtures remain `comfortable` and compact CSS is scoped under `[data-dashboard-density="compact"]`, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` restored after dev-server auto-modification; generated Playwright artifacts removed; `recommendation-log.json` remains untouched and untracked |

---

## 16C. Release Verification

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `95da2ccb48ff6cf4a862d2b82e43caed3d3385fa` (`feat: apply Phase 16 dashboard preferences`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `95da2cc` - run `50992857045`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `50992856855` on `95da2cc` |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `95da2ccb48ff6cf4a862d2b82e43caed3d3385fa`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated settings/forecast protection | `GET /api/settings` and `POST /api/analytics/forecasting/run` returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51246506011` on `95da2cc` |
| Production manual uptime workflow | Success - run `51246511393` on `95da2cc` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51231592191` and scheduled smoke success `51070278540` on `95da2cc` |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

Follow-up (2026-12-23): after the implementation verification, a newly
published high-severity Dependabot alert (#7, GHSA-mc5p-3gj7-h877) flagged the
frontend transitive `es-toolkit@1.50.0` via `recharts@3.11.3`; the fixed
version is `1.53.1`. Dependabot PR #20 bumped `es-toolkit` to `1.54.0`
(lockfile-only), passed all PR checks (CI `51225180308`, CodeQL `51225180319`,
Dependency review `51225180291`), and merged as
`5c034dfa551d8cac0a774f34b88643a0196ab64c`. Re-verified on `5c034df`: fresh
`npm ci`, `npm audit --audit-level=high` 0 vulnerabilities, typecheck, lint,
24/24 unit tests, production build, 26/26 full-stack non-visual E2E, CI run
`51247849628` (5/5 jobs), CodeQL run `51247849682`, production release/health/
ready and unauthenticated settings/forecast `401` checks matching `5c034df`,
manual smoke run `51248968816`, and manual uptime run `51248971862`. Open
Dependabot alerts returned to 0; details are recorded in
`docs/security/dependency-triage.md`. This dependency-triage and evidence
update is a follow-up docs commit.

---

## 16D. Deferred / Follow-ups Carried Forward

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
- Phase 16 follow-up: include the observed historical series in the forecast
  run response (or merge `GET /api/dashboard/forecasting` history) so the saved
  historical date range filters populated rows in addition to selecting the
  filter control.
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
