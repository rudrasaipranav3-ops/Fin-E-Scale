# Phase 10 — Automated Model Monitoring & Drift Signals Checklist

Started 2026-12-19. Scope and verification are tracked here.

Related documents:

- [`docs/operations/model-monitoring.md`](./model-monitoring.md) — endpoint, thresholds, models, and signal catalog
- [`docs/operations/monitoring.md`](./monitoring.md) — production observability and scheduled checks
- [`docs/operations/phase-9-checklist.md`](./phase-9-checklist.md) — prior phase closeout

---

## 10A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Read-only monitoring service | Done | `backend/src/services/model-monitoring.service.js`: `MONITORING_THRESHOLDS`, `calculateRevenueDrift`, and `buildModelMonitoringOverview`; computes from persisted ML outputs and existing tables with no schema migration |
| Model coverage | Done | Segmentation, churn, CLV, recommendations, market basket, and forecasting reports with freshness, coverage, sample size, model version, module metrics, and severity-tagged signals |
| Drift signals | Done | Previous-run churn and CLV comparisons when distinct history exists; anchored latest 28-day vs preceding 28-day completed-order revenue drift |
| Monitoring API route/controller | Done | `backend/src/controllers/monitoring.controller.js` and `backend/src/routes/monitoring.routes.js`; `GET /api/monitoring/overview` mounted at `/api/monitoring` in `backend/src/app.js` with `authenticate` |
| API metadata | Done | `/api` index advertises `monitoring.overview`; backend metadata test asserts it |
| User scoping and safety | Done | Every query filters by `req.user.id`; unauthenticated requests return `401`; response omits user email/credentials; admin accounts without own data receive `no_data` |
| Backend integration tests | Done | `backend/tests/api.test.js` adds 5 monitoring tests (401, seeded shape/metrics/drift, churn drift history, cross-user empty isolation, anchored revenue-drift unit cases) |
| Model Monitoring dashboard UI | Done | `frontend/src/components/dashboard/ModelMonitoringModule.tsx`: summary cards, revenue drift panel, six model cards with highlights and severity-styled signals, loading/error/empty states, session-expiry handling, and refresh control |
| Dashboard tab integration | Done | `frontend/src/app/dashboard/page.tsx`: `monitoring` tab after Forecasting, sidebar item, page title, deep link `/dashboard?tab=monitoring`, render branch |
| Accessibility verification and fixes | Done | `frontend/e2e-fullstack/accessibility.spec.ts` includes Model Monitoring in both themes with a 60 s timeout; fixed light-theme emerald badge contrast and replaced invalid `<dl>` hint markup; axe critical/serious checks pass |
| Full-stack monitoring E2E | Done | `frontend/e2e-fullstack/monitoring.spec.ts`: seeded health/coverage/metrics/drift rendering, deep link and refresh, admin empty state; does not assert the time-sensitive overall health status |
| Documentation | Done | `docs/operations/model-monitoring.md`, monitoring observability cross-link, README features/API/testing/status/future scope updates |

---

## 10B. Local Verification (2026-12-19)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 47/47 pass, including 5 model monitoring tests |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 17/17 pass |
| Frontend production build (`npm run build`) | Pass |
| Full-stack monitoring E2E (`monitoring.spec.ts`) | 3/3 pass (seeded rendering, deep link + refresh, admin empty state) |
| Full-stack accessibility E2E (`accessibility.spec.ts`) | 2/2 pass (dark and light themes, including Model Monitoring) |
| Full-stack keyboard E2E (`keyboard.spec.ts`) | 3/3 pass |
| Dependency audits (`backend` and `frontend` `npm audit --audit-level=high`) | 0 vulnerabilities |

Local accessibility run initially found two serious issues on the new tab
(light-theme healthy badge contrast at 4.45:1 and a `<p>` inside a `<dl>`
group); both were fixed, and the accessibility test timeout was raised to 60 s
because scanning the additional module pushed each theme past the 30 s default.

---

## 10C. Release Verification (2026-12-19)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done — implementation commit `8c08b26` (`feat: add Phase 10 model monitoring and drift signals`); this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success — run `50461053717`, 5/5 jobs green |
| CodeQL status | Success — run `50461053758` (`javascript-typescript` and `python`) |
| Open CodeQL / Dependabot alerts and open PRs | 0 CodeQL alerts, 0 Dependabot alerts, 0 open PRs |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `8c08b26767f7454b9b0293cc7ac207c6cfb480a0`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected); `/api/ready` 200 (`status=READY`, database + ML true); unauthenticated `/api/monitoring/overview` returned `401` with `authenticated: false` |
| Production manual smoke workflow | Success — run `50461458260` on `8c08b26` |
| Production manual uptime workflow | Success — run `50461460512` on `8c08b26` |
| Scheduled workflow recheck | Latest scheduled uptime success `50433247074` on `afb0f04`; no scheduled run yet on `8c08b26` because GitHub cron dispatch remains delayed/sparse; manual dispatches pass |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 10D. Deferred / Follow-ups Carried Forward

- **Urgent (from Phase 8):** rotate the production Prisma Postgres credentials
  exposed in git history and update Vercel, local, and backup secrets
  (`docs/security/secret-management.md`).
- Phase 8 external items remain credential/provider-gated: Sentry DSN and
  source-map verification, `ALERT_WEBHOOK_URL`, Prisma Postgres backup/PITR
  verification, and the long-term object-storage backup adapter.
- Phase 9 future enhancements: database-level role constraint/enum, audit-log
  UI, admin-initiated account suspension/deletion, and self-service admin
  request workflow.
- Phase 10 future enhancements: scheduled background monitoring evaluations,
  admin cross-user monitoring views, configurable per-user thresholds, and
  automated retraining triggers. On-demand in-app alert sync was delivered in
  Phase 11 (`phase-11-checklist.md`); scheduled evaluations, email/webhook
  delivery, admin cross-user views, configurable thresholds, and retraining
  triggers remain future work.
