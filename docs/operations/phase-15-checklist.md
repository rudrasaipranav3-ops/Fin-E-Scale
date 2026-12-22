# Phase 15 — Notification Priority/Date Filters and Alert Preference Enforcement Checklist

Started 2026-12-22. Scope and verification are tracked here.

Related documents:

- [`docs/operations/notifications.md`](./notifications.md) — notification API, priority/date filters, preference enforcement, dashboard behavior, accessibility, and tests
- [`docs/security/rbac.md`](../security/rbac.md) — user-scoping policy for notification routes, filters, preferences, and cursor ownership
- [`docs/operations/phase-14-checklist.md`](./phase-14-checklist.md) — prior search, sorting, and cursor-pagination record
- [`docs/operations/model-monitoring.md`](./model-monitoring.md) — alert sync and notification integration

---

## 15A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Query validation | Done | `backend/src/controllers/notification.controller.js`: `parseNotificationListQuery` adds `priority` (`low`, `medium`, `high`, case-insensitive/trimmed, default all), strict calendar `from`/`to` (`YYYY-MM-DD`, real calendar date check, single string per parameter), and rejects `from > to` with `"from cannot be after to."`; repeated/array values are rejected with safe messages |
| Priority and date-range filtering | Done | `getNotifications` applies case-insensitive `priority` matching and `createdAt` UTC bounds (`from` at `T00:00:00.000Z` inclusive, `to` as `<` the next UTC day) inside the same owned-row `where` used by type/status/search filters and keyset cursor pagination; existing response contract and global `counts` are unchanged |
| Removed duplicate generator | Done | Removed the unused duplicate `generateForecastNotifications` implementation from `notification.controller.js`; `analytics.controller.js` continues to use the single generator in `notification.service.js` |
| Alert preference enforcement | Done | `backend/src/services/notification.service.js`: `generateForecastNotifications` loads the caller's `forecastAlerts`/`riskAlerts`/`recommendationAlerts` once, defaults missing settings/fields to enabled, and returns `{ created, skipped, suppressed }`. Risk alerts map to `riskAlerts`; planning recommendations are skipped before evaluation; all other business recommendations (including `revenue-opportunity`, stored as `type = "forecast"`) map to `recommendationAlerts`; strong/weak forecast days map to `forecastAlerts`. Suppressed categories are counted separately and not deduplicated/stored |
| Dashboard state and data flow | Done | `frontend/src/app/dashboard/page.tsx`: priority and from/to state, `priority`/`from`/`to` sent with existing notification query parameters, first-page reloads and cursor reset on change, staleness guard intact, valid-range adjustment when a new bound would invert `from > to`, and clear-read/refresh/load-more carry the active filters |
| Dashboard notification UI | Done | Labelled **Filter by priority** selector (**All priorities**, **High priority**, **Medium priority**, **Low priority**), labelled **From date**/**To date** inputs (`YYYY-MM-DD`), updated `${listTotal} matching` summary for any active filter/search/priority/date, no-match state with **Clear filters** resetting type/priority/dates, and preserved search/sort/pagination controls |
| Accessibility | Done | New controls have associated labels, existing muted text tokens remain `/60` or stronger, icon-only controls retain explicit accessible names, and the both-theme notification-dialog axe scan asserts the priority selector and date inputs are rendered before scanning |
| Backend integration tests | Done | `backend/tests/api.test.js`: `"filters notifications by priority and inclusive date range"` verifies case-insensitive priority, inclusive `from`/`to` (from-only, to-only, single-day), combined type/status/priority/range queries, priority + cursor pagination with `mode`/`nextCursor`/`offset: null`, foreign matching row exclusion, and safe `400` for invalid/repeated priority, invalid calendar dates, repeated dates, and inverted ranges. `"respects alert preferences when generating forecast notifications"` verifies default-enabled creation, deduplication, per-category suppression mapping/counting, and no stored rows for suppressed categories |
| Full-stack notification E2E | Done | `frontend/e2e-fullstack/notifications.spec.ts`: new test issues deterministic `priority=high`, `from=2026-12-12`, `to=2026-12-12`, combined no-match priority+date requests, asserts filtered/no-match states, and verifies **Clear filters** restores the unfiltered seeded list without filter query params |
| Accessibility E2E | Done | `frontend/e2e-fullstack/accessibility.spec.ts`: confirms the notification dialog's priority selector and **From date**/**To date** inputs are visible alongside existing both-theme axe scans |
| Dependency PR triage | Done | Reviewed Dependabot cycle: merged #14 (`@sentry/node`), #16 (frontend minor/patch group), and #19 (ML minor/patch group); kept major PRs #17 (`motion` 15) and #18 (`typescript` 7) open/deferred with compatibility rationale recorded in `docs/security/dependency-triage.md`; fresh installs and local verification run against merged `main` |
| No schema or external delivery changes | Done | Reuses existing `Notification` columns/indexes and `UserSettings` preference columns; no Prisma migration, scheduler, email/webhook delivery, retention worker, or changes to the frozen V4.1 forecasting pipeline |
| Documentation | Done | `README.md` feature/API/testing/validation/hardening/status/Phase 15 updates, `docs/operations/notifications.md` API/preference/dashboard/testing/operational-boundary updates, `docs/security/rbac.md` filter/preference/test updates, `docs/security/dependency-triage.md` 2026-12-22 cycle disposition, and this checklist |

---

## 15B. Local Verification (2026-12-22)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 54/54 pass, including the new priority/date-range filtering and forecast alert-preference enforcement tests |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities after fresh `npm ci` on merged `main` |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 17/17 pass |
| Frontend production build (`npm run build`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities after fresh `npm ci` on merged `main` |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from merged `requirements-dev.txt`: `pip-audit -r requirements.txt` and `-r requirements-dev.txt` report `No known vulnerabilities found`; `pytest` 4/4 pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`) | 24/24 pass in one run: accessibility 4/4, admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 4/4 (including the new priority/date/filter-clear test) |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The notification dialog remains closed in existing visual captures, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` restored after dev-server auto-modification; no generated logs or Windows snapshots tracked; `recommendation-log.json` remains untouched and untracked |

---

## 15C. Release Verification (2026-12-22)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done — implementation commit `e2daedef2a13846748a62aa35e75b4174a5359eb` (`feat: add Phase 15 notification priority/date filters and preference enforcement`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `e2daede` — run `50984751550`, 5/5 jobs green (Frontend typecheck/build/lint/test, Backend integration tests, Full-stack authenticated E2E, Lighthouse performance budgets, ML service tests) |
| CodeQL status | Success — run `50984751552` on `e2daede` |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1); prior dependency PRs #14, #16, and #19 were reviewed and merged on `main` before Phase 15 |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `e2daedef2a13846748a62aa35e75b4174a5359eb`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated notification protection | `GET /api/notifications`, `?priority=high`, `?from=2026-12-01&to=2026-12-31`, `?priority=urgent`, `?from=2026-02-30`, `?from=2026-12-31&to=2026-12-01`, and `DELETE /api/notifications/read` all returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success — run `50985647107` on `e2daede` |
| Production manual uptime workflow | Success — run `50985650712` on `e2daede` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `50958023005` (2026-12-22T02:53:03Z) and scheduled smoke success `50820677575` (2026-12-21T14:19:37Z) on prior release `6255203`; manual dispatches on `e2daede` pass |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 15D. Deferred / Follow-ups Carried Forward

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
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
