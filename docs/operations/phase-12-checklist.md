# Phase 12 — Admin Aggregate Platform Monitoring Checklist

Started 2026-12-20. Scope and verification are tracked here.

Related documents:

- [`docs/operations/model-monitoring.md`](./model-monitoring.md) — monitoring endpoints, thresholds, signal catalog, alert sync, and admin aggregate schema
- [`docs/security/rbac.md`](../security/rbac.md) — admin role policy, endpoint scoping, and UI permissions
- [`docs/operations/monitoring.md`](./monitoring.md) — production observability and platform monitoring
- [`docs/operations/phase-11-checklist.md`](./phase-11-checklist.md) — prior alert-sync implementation and verification record

---

## 12A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Admin aggregate monitoring service | Done | `backend/src/services/admin-monitoring.service.js`: `buildAdminMonitoringOverview` loads user IDs, recomputes each account's overview with the existing `buildModelMonitoringOverview` service in batches of four, and reduces results immediately to counts; no user/customer/signal-message data leaves the function |
| Aggregate payload | Done | Returns `generatedAt`, `accounts` (total/healthy/warning/critical/noData), `models` (total/healthy/warning/critical/missing), `signals` (active/warning/critical), `revenueDrift` (healthy/warning/critical/insufficientData), and `notifications` (total/unread monitoring notifications); counts are internally consistent |
| Admin route/controller | Done | `backend/src/controllers/admin.controller.js` (`getAdminMonitoringOverview`) and `backend/src/routes/admin.routes.js` (`GET /api/admin/monitoring/overview`) behind `authenticate` and `requireAdmin`; returns safe `500` on failure |
| API metadata | Done | `/api` index advertises `admin.monitoringOverview = "GET /api/admin/monitoring/overview"`; backend metadata test asserts it |
| RBAC and privacy | Done | Unauthenticated requests return `401` with `authenticated: false`; standard users receive `403` (`Admin access required.`); response contains aggregate counts only and never user IDs, names, emails, passwords, dataset/customer values, or raw signal messages |
| No schema or side effects | Done | Reuses existing tables and monitoring service; no Prisma migration, no notification/alert writes, no model runs, and no audit writes |
| Backend integration tests | Done | `backend/tests/api.test.js`: metadata assertion, `401`/`403` coverage for the new route, and an aggregate test asserting response keys, count identities, no-data/active fixtures, absence of sensitive values, and unchanged monitoring notification count |
| Admin Platform Monitoring UI | Done | `frontend/src/app/settings/page.tsx`: admin-only **Platform Monitoring** card loads `GET /api/admin/monitoring/overview`, renders four aggregate metric tiles plus revenue-drift breakdown, loading/`role="status"` and error/`role="alert"` states, and a manual **Refresh** control (`aria-label="Refresh platform monitoring"`) |
| Settings accessibility remediation | Done | Preferences selects now have associated labels via `useId` + `htmlFor`; low-opacity Settings text tokens were raised to `/60` so contrast passes in both themes |
| Full-stack admin E2E | Done | `frontend/e2e-fullstack/admin.spec.ts`: admin sees aggregate Platform Monitoring metrics, refresh works, and card text contains no admin/user email, name, dataset, or customer values; standard users see no Platform Monitoring or User Management cards |
| Accessibility E2E | Done | `frontend/e2e-fullstack/accessibility.spec.ts`: admin Settings page with Platform Monitoring passes axe (critical/serious) in both dark and light themes |
| Documentation | Done | README feature/API/testing/RBAC/hardening/status updates, `docs/operations/model-monitoring.md`, `docs/operations/monitoring.md`, and `docs/security/rbac.md` |

---

## 12B. Local Verification (2026-12-20)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 50/50 pass, including aggregate platform monitoring metadata, `401`/`403`, privacy, and no-side-effect assertions |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 17/17 pass |
| Frontend production build (`npm run build`) | Pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`) | 20/20 pass in one run: accessibility 4/4 (both themes plus admin Settings), admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4 |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. No Windows snapshots are committed |
| Dependency audits (`backend` and `frontend` `npm audit --audit-level=high`) | 0 vulnerabilities |

The new Settings accessibility scan initially failed on pre-existing low-contrast
Settings copy (`text-foreground/45`, `/50`, `/55` in light/dark themes) and three
preference `<select>` controls without accessible names; tokens were raised to
`/60` and labels were associated, after which both theme scans pass.

---

## 12C. Release Verification (2026-12-20)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done — implementation commit `6dc281d` (`feat: add Phase 12 admin platform monitoring aggregate`); this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success — run `50595659038`, 5/5 jobs green (Frontend typecheck/build/lint/test, Backend integration tests, Full-stack authenticated E2E, Lighthouse performance budgets, ML service tests) |
| CodeQL status | Success — run `50595659232` |
| Open CodeQL / Dependabot alerts and open PRs | 0 CodeQL alerts, 0 Dependabot alerts, 0 open PRs |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `6dc281daf4455ba0d2336d3c002b0f3516b6ae97`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected); `/api/ready` 200 (`status=READY`, database + ML true); unauthenticated `GET /api/admin/monitoring/overview` returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success — run `50596569603` on `6dc281d` |
| Production manual uptime workflow | Success — run `50596571445` on `6dc281d` |
| Scheduled workflow recheck | Scheduled uptime runs remain sparse; latest observed scheduled success `50588694218` on `b5ebb50` (2026-12-20T05:59:39Z); manual dispatches on `6dc281d` pass |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 12D. Deferred / Follow-ups Carried Forward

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
  evaluation, email/webhook delivery for model health alerts, configurable
  per-user thresholds and preference mapping, and automated retraining
  triggers.
- Phase 12 future enhancements: per-account cross-user monitoring drill-down
  (the admin view is intentionally counts-only), pagination/filtering if the
  aggregate endpoint needs to scale to large account counts (it currently
  recomputes each account overview on request in bounded batches), and
  historical trend/audit snapshots of platform monitoring health.
