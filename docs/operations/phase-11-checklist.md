# Phase 11 — Model Health Alert Sync Checklist

Started 2026-12-19. Scope and verification are tracked here.

Related documents:

- [`docs/operations/model-monitoring.md`](./model-monitoring.md) — monitoring endpoints, thresholds, signal catalog, alert sync semantics, and preference mapping
- [`docs/operations/monitoring.md`](./monitoring.md) — production observability, scheduler caveats, and platform monitoring
- [`docs/operations/phase-10-checklist.md`](./phase-10-checklist.md) — prior monitoring implementation and verification record

---

## 11A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Monitoring alert service | Done | `backend/src/services/monitoring-alert.service.js`: `MONITORING_ALERT_TYPE`, `syncMonitoringAlerts`; recomputes the user-scoped overview, maps active warning/critical model signals and revenue drift to `monitoring` notifications, and returns created/skipped/suppressed counts |
| Alert preferences and isolation | Done | Preferences map `forecastAlerts` (forecasting + revenue drift), `riskAlerts` (segmentation, churn, CLV, market basket), and `recommendationAlerts` (recommendations); missing settings default enabled; every query and write is scoped to `req.user.id` |
| Deduplication and priority | Done | PostgreSQL transaction advisory lock plus lookup on user, type, title, `relatedMetric`, and `relatedDate`; repeated/concurrent checks skip existing active alerts; critical signals use `high` priority and warnings use `medium`; titles are prefixed `Critical:` or `Warning:` |
| Alert sync API route/controller | Done | `backend/src/controllers/monitoring.controller.js` (`syncMonitoringAlerts`) and `backend/src/routes/monitoring.routes.js`; `POST /api/monitoring/alerts` mounted at `/api/monitoring` in `backend/src/app.js` behind `authenticate` |
| API metadata | Done | `/api` index advertises `monitoring.alerts = "POST /api/monitoring/alerts"`; backend metadata test asserts it |
| No schema or delivery changes | Done | Reuses existing `Notification` and `UserSettings` tables; no Prisma migration, no scheduler, no email/webhook/external delivery, and no model retraining or writes to model output tables |
| Model Monitoring alert control | Done | `frontend/src/components/dashboard/ModelMonitoringModule.tsx`: **Check alerts** button (`aria-label="Check alerts for model health signals"`), POST to `/api/monitoring/alerts`, session-expiry handling, inline `role="status"`/`role="alert"` result with created/skipped/preference-muted counts, and dashboard notification refresh callback |
| Dashboard notification integration | Done | `frontend/src/app/dashboard/page.tsx`: passes `loadNotifications` as `onAlertsSynced`, reloads bell/unread count after sync, renders type-specific notification icons, and mentions model health signals in notification copy |
| Settings descriptions | Done | `frontend/src/app/settings/page.tsx`: notes which model signals each alert preference controls and clarifies email delivery is gated by delivery configuration |
| Backend integration tests | Done | `backend/tests/api.test.js`: unauthenticated POST returns 401; metadata assertion; seeded sync creates deduplicated monitoring notifications and persists them; repeated sync creates none; preference suppression/isolation and no-data admin behavior verified |
| Full-stack monitoring E2E | Done | `frontend/e2e-fullstack/monitoring.spec.ts`: alert check creates notifications, updates bell unread state, renders revenue-drift and churn monitoring notifications, and reports an up-to-date state on repeat sync; existing rendering, deep-link/refresh, and admin empty-state tests remain |
| Accessibility verification | Done | Fixed `label-content-name-mismatch` on the alert button by including the visible `Check alerts` text in its accessible name; both-theme axe scans pass including Model Monitoring |
| Documentation | Done | `docs/operations/model-monitoring.md`, `docs/operations/monitoring.md`, `docs/operations/phase-10-checklist.md`, and README feature/API/testing/security/status updates |

---

## 11B. Local Verification (2026-12-20)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 49/49 pass, including 2 new monitoring alert-sync tests plus metadata/auth assertions |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 17/17 pass |
| Frontend production build (`npm run build`) | Pass |
| Full-stack monitoring E2E (`monitoring.spec.ts`) | 4/4 pass (rendering, deep link + refresh, alert sync/dedupe, admin empty state) |
| Full-stack accessibility E2E (`accessibility.spec.ts`) | 2/2 pass (dark and light themes, including Model Monitoring) |
| Remaining non-visual full-stack suite | 17/19 pass in one combined run: accessibility (2), admin (2), authenticated (6), keyboard (3), monitoring (4). The two `visual.spec.ts` cases require committed Linux snapshot baselines and fail only on Windows due to missing `win32` baselines; generated local snapshots were removed and CI verifies the Linux baselines |
| Dependency audits (`backend` and `frontend` `npm audit --audit-level=high`) | 0 vulnerabilities |

Local accessibility verification initially flagged `label-content-name-mismatch`
on the new alert button (`aria-label` did not include the visible text); the
label now starts with `Check alerts`, and both theme scans pass.

---

## 11C. Release Verification (2026-12-20)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done — implementation commit `40b385e` (`feat: add Phase 11 model health alert sync`); this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success — run `50592323797`, 5/5 jobs green |
| CodeQL status | Success — run `50592323754` |
| Open CodeQL / Dependabot alerts and open PRs | 0 CodeQL alerts, 0 Dependabot alerts, 0 open PRs |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `40b385e96f7160523289d3d0677950b2cbc2a491`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected); `/api/ready` 200 (`status=READY`, database + ML true); unauthenticated `GET /api/monitoring/overview` and `POST /api/monitoring/alerts` both returned `401` with `authenticated: false` |
| Production manual smoke workflow | Success — run `50592700713` on `40b385e` |
| Production manual uptime workflow | Success — run `50592702793` on `40b385e` |
| Scheduled workflow recheck | Scheduled uptime runs remain sparse; latest observed scheduled success `50588694218` on `b5ebb50`; manual dispatches on `40b385e` pass |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 11D. Deferred / Follow-ups Carried Forward

- **Urgent (from Phase 8):** rotate the production Prisma Postgres credentials
  exposed in git history and update Vercel, local, and backup secrets
  (`docs/security/secret-management.md`).
- Phase 8 external items remain credential/provider-gated: Sentry DSN and
  source-map verification, `ALERT_WEBHOOK_URL`, Prisma Postgres backup/PITR
  verification, and the long-term object-storage backup adapter.
- Phase 9 future enhancements: database-level role constraint/enum, audit-log
  UI, admin-initiated account suspension/deletion, and self-service admin
  request workflow.
- Phase 11 future enhancements: scheduled/automatic monitoring alert
  evaluation, email/webhook delivery for model health alerts, admin cross-user
  monitoring views, configurable per-user thresholds and preference mapping,
  and automated retraining triggers. Alert sync remains explicit, on-demand,
  in-app, and scoped to the current user.
