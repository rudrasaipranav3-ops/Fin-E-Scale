# Phase 19 - Notification Page Size and Retention Scope Checklist

Started 2026-12-23. Scope and verification are tracked here.

Related documents:

- [`README.md`](../../README.md) - feature, API, testing, and phase status overview
- [`docs/operations/notifications.md`](./notifications.md) - notification API, dashboard behavior, testing, and operational boundaries
- [`docs/operations/phase-18-checklist.md`](./phase-18-checklist.md) - prior phase record and deferred notification follow-ups
- [`docs/security/rbac.md`](../security/rbac.md) - notification route scoping policy

---

## 19A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Bounded clear-read retention query | Done | `backend/src/controllers/notification.controller.js` adds `parseNotificationRetentionQuery` and optional `olderThanDays` handling in `clearReadNotifications`. Valid values are strict integers `1`-`3650`; the cutoff is computed from server time and narrows the existing `{ userId, read: true }` delete to `createdAt < cutoff`. Invalid, out-of-range, non-integer, negative, or repeated query values return a safe `400` before any database call. Omitting the parameter preserves clear-all-read behavior |
| Retention route validation | Done | `backend/src/routes/notification.routes.js` parses `req.query` on `DELETE /api/notifications/read` and returns the safe `400` body directly (and catches `NotificationQueryError`), because the production global error handler masks thrown error messages. Route ordering before `DELETE /api/notifications/:id` is unchanged |
| Backend retention and isolation tests | Done | `backend/tests/api.test.js` adds a retention test creating deterministic old read, recent read, old unread, and another user's old read fixtures. It expects `400` for `olderThanDays` values `0`, `-1`, `abc`, `1.5`, `3651`, and repeated parameters; `DELETE /api/notifications/read?olderThanDays=30` deletes only the old read row while preserving the recent read, old unread, and foreign old read rows |
| Notification preference utilities | Done | New `frontend/src/utils/notification-preferences.ts` defines the page-size allowlist (`10`, `20`, `50`, `100`; default `20`), `localStorage` key `fin-e-scale.notification-page-size`, parsing/normalization with malformed-value fallback, and clear-scope options (**All read**, **Older than 30/90/180 days**) mapped to an optional `olderThanDays` query value. New `frontend/src/utils/notification-preferences.test.ts` covers options, defaults, numeric/numeric-string parsing, fallback behavior, scope normalization, and query mapping |
| Dashboard page-size and clear-scope UI | Done | `frontend/src/app/dashboard/page.tsx` adds a labelled **Per page** selector feeding the chosen `limit` into the initial fetch, refresh, load-more, delete, and clear-read reloads; the choice initializes from and persists to `localStorage`. It also adds a labelled **Clear read scope** selector; `Clear read` appends `?olderThanDays=<scope>` for non-**All read** scopes. Existing request-staleness guards, ownership-scoped requests, filter reset behavior, and disabled-state handling are preserved |
| Full-stack notification and accessibility E2E | Done | `frontend/e2e-fullstack/notifications.spec.ts` adds coverage asserting **Per page** options and default, a `limit=50` first-page request, `localStorage` persistence, reload restore, **Clear read scope** options, and the `DELETE /api/notifications/read?olderThanDays=30` request followed by an active-filter refresh. `frontend/e2e-fullstack/accessibility.spec.ts` verifies both new comboboxes are visible and scans the open dialog in both dark and light themes |
| Documentation | Done | `README.md`, `docs/operations/notifications.md`, `docs/security/rbac.md`, and this checklist |

---

## 19B. Local Verification (2026-12-23)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 56/56 pass, including the new retention-bounded clear-read and isolation test |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 38/38 pass (forecast 17, dashboard preferences 7, forecast series 7, notification preferences 7) |
| Frontend production build (`npm run build`) | Pass (Next.js 16.5.3 Turbopack production build) |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean temporary virtual environment installed from `requirements.txt` and `requirements-dev.txt` plus `pip-audit`: both `pip-audit -r` runs report `No known vulnerabilities found`; `pytest` 4/4 pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`, `preferences`) | 27/27 pass in one run: accessibility 4/4, admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 5/5, preferences 2/2. Includes page-size persistence/reload and retention-scope clear-read coverage in both-theme axe scans |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The changes are inside the notification dialog while visual snapshots capture the default dashboard overview, command palette, and customer drawer, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` restored after dev-server auto-modification; generated Playwright artifacts removed; `recommendation-log.json` remains untouched and untracked (0 bytes) |

---

## 19C. Release Verification

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done - implementation commit `5e378ea480b04b24234d405991a9f03d5331f0ac` (`feat: apply Phase 19 notification preferences`), which is the verified production release; this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success on `5e378ea` - run `51275134181`, 5/5 jobs green (`Frontend typecheck, build, lint, test`, `Backend integration tests`, `Full-stack authenticated E2E`, `Lighthouse performance budgets`, `ML service tests`) |
| CodeQL status | Success - run `51275134239` on `5e378ea` |
| Open CodeQL / Dependabot alerts and open PRs | 0 open CodeQL alerts, 0 open Dependabot alerts; 2 open Dependabot major PRs deferred (#17 `motion` 12 -> 15 and #18 `typescript` 5.9 -> 7.1) |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `5e378ea480b04b24234d405991a9f03d5331f0ac`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated route protection | `GET /api/settings`, `POST /api/analytics/forecasting/run`, and `DELETE /api/notifications/read?olderThanDays=30` returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success - run `51275960983` on `5e378ea` |
| Production manual uptime workflow | Success - run `51275965200` on `5e378ea` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `51231592191` and scheduled smoke success `51070278540` on `95da2cc` (latest scheduled runs available) |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 19D. Deferred / Follow-ups Carried Forward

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
- Phase 13/14/15/19 future enhancements: a scheduled background retention job
  or archival adapter (clear-read remains user-initiated, now with an optional
  `olderThanDays` window), syncing the page-size preference through
  `UserSettings` (currently browser-local `localStorage` only, which would
  require a schema migration), dedicated full-text/trigram search indexing if
  per-user notification volume grows substantially, and email/webhook delivery
  channels (currently in-app only).
- Phase 17 follow-up resolved: the **Last 180 Days** and **All History**
  filters now use up to 365 display days while the model input remains fixed
  at the latest 90 days.
- Open Dependabot major PRs deferred: #17 (`motion` 12 -> 15) and #18
  (`typescript` 5.9 -> 7.1, currently failing CI checks).
