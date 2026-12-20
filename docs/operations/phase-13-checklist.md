# Phase 13 — Notification Center Filtering, Pagination, and Read Cleanup Checklist

Started 2026-12-20. Scope and verification are tracked here.

Related documents:

- [`docs/operations/notifications.md`](./notifications.md) — notification API, query validation, dashboard behavior, accessibility, and tests
- [`docs/security/rbac.md`](../security/rbac.md) — user-scoping policy for notification routes
- [`docs/operations/model-monitoring.md`](./model-monitoring.md) — alert sync and notification integration
- [`docs/operations/phase-12-checklist.md`](./phase-12-checklist.md) — prior aggregate platform monitoring implementation and verification record

---

## 13A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Query validation | Done | `backend/src/controllers/notification.controller.js`: `parseNotificationListQuery` validates `limit` (`1`–`100`, default `20`), `offset` (non-negative integer, default `0`), `type` (`risk`, `forecast`, `recommendation`, `monitoring`), and `status` (`all`, `unread`, `read`); values are trimmed/lowercased, repeated parameters arriving as arrays are rejected, and invalid input returns safe route-level `400` messages before any database call |
| Filtered, paginated list | Done | `getNotifications` scopes queries to `userId`, applies optional case-insensitive `type` and `read` status filters, orders by `createdAt desc, id desc`, and returns existing `notifications`/`unreadCount` fields plus global `counts` (`total`/`unread`/`read`) and filtered `pagination` (`total`/`limit`/`offset`/`hasMore`) |
| Bulk read cleanup | Done | `clearReadNotifications` runs `deleteMany({ where: { userId, read: true } })` and returns `deletedCount`; `DELETE /api/notifications/read` is registered before `DELETE /api/notifications/:id` in `backend/src/routes/notification.routes.js` |
| API metadata | Done | `backend/src/app.js` `/api` index advertises `notifications.list`, `create`, `markAllRead`, `markRead`, `clearRead`, and `delete`; backend metadata test asserts the new entries |
| Auth, ownership, and privacy | Done | Notification router remains behind `authenticate`; all reads/mutations scope to `req.user.id`; `401` protection covers list and clear-read; backend test confirms clear-read leaves unread rows and an admin's notification untouched |
| Dashboard state and data flow | Done | `frontend/src/app/dashboard/page.tsx`: filter state, page total/`hasMore`, loading-more/action state, read-count tracking, request-id staleness guard, `fetchNotifications`, filter-change refetch, **Load more**, **Clear read**, mark-read/mark-all-read/delete count updates, and refresh wiring for model alert sync |
| Dashboard notification UI | Done | Embedded `NotificationDropdown`: **All**/**Unread**/**Risk**/**Forecast**/**Recommendations**/**Monitoring** filter chips in a labelled group with `aria-pressed`, dynamic unread/filtered summary, **Refresh**, **Mark all read**, **Clear read**, **Load more** footer, filtered empty states, inline error/retry and skeleton states, and aligned accessible names for visible labels |
| Accessibility fixes | Done | Axe scans caught `aria-prohibited-attr` on the decorative unread dot (changed to `aria-hidden="true"` alongside visible **Unread** text) and `label-content-name-mismatch` on **Clear read** (removed the mismatched `aria-label` while keeping `title`); the notification dialog now passes critical/serious checks in both themes |
| Backend integration tests | Done | `backend/tests/api.test.js`: metadata, `401`, seeded notification flows, type/status filtering (including uppercase type), offset pagination/`hasMore`, global counts/`unreadCount`, invalid query `400` cases (limit bounds/non-integer, negative/fractional offset, unknown type/status, repeated type), bulk clear-read, unread preservation, and cross-user isolation; total suite is now 51 tests |
| Full-stack notification E2E | Done | `frontend/e2e-fullstack/notifications.spec.ts`: seeded dialog and counts, filter chip requests, empty filtered state and **Show all**, mark-read and mark-all-read count updates, **Clear read** cleanup with refreshed counts and hidden action, plus deterministic mocked pages proving `offset=0` then `offset=20` **Load more** behavior |
| Accessibility E2E | Done | `frontend/e2e-fullstack/accessibility.spec.ts`: opens the seeded notification dialog and scans filters/items/footer in dark and light themes; resets seeded data before each test and after the spec so prior module runs (which generate forecast notifications) cannot displace seeded items from page one |
| No schema or external delivery changes | Done | Reuses the existing `Notification` table and read flag; no Prisma migration, scheduler, email/webhook delivery, retention worker, or changes to the frozen V4.1 forecasting pipeline |
| Documentation | Done | `README.md` feature/API/testing/validation/hardening/status updates, new `docs/operations/notifications.md`, `docs/security/rbac.md` scoping/tests updates, `docs/operations/model-monitoring.md` notification integration link, and this checklist |

---

## 13B. Local Verification (2026-12-20)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 51/51 pass, including notification filtering, pagination, validation, clear-read, and cross-user isolation |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 17/17 pass |
| Frontend production build (`npm run build`) | Pass |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`) | 22/22 pass in one run: accessibility 4/4, admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 2/2 |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The notification dialog remains closed in existing visual captures, so no baseline regeneration is expected. No Windows snapshots are committed |
| Dependency audits (`backend` and `frontend` `npm audit --audit-level=high`) | 0 vulnerabilities each |

Fixes made during local verification:

- The first notification-dialog axe scan reported a serious
  `aria-prohibited-attr` violation for `aria-label="Unread"` on a plain `span`
  and a serious `label-content-name-mismatch` for **Clear read**'s longer
  `aria-label`. The dot became `aria-hidden="true"` and the button relies on
  its visible text (with a `title` tooltip), after which both theme scans pass.
- The light-theme accessibility run originally missed the seeded forecast
  notification because the dark-theme test had navigated all analytics modules,
  including the forecasting tab's auto-run, which generated newer
  notifications and pushed the seeded item off page one. The accessibility
  spec now resets the deterministic fixture before each test and after the
  spec.

---

## 13C. Release Verification (2026-12-20)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Done — implementation commit `27ac3e4` (`feat: add Phase 13 notification center filters and cleanup`); this evidence update is a follow-up docs commit |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Success — run `50607457431`, 5/5 jobs green (Frontend typecheck/build/lint/test, Backend integration tests, Full-stack authenticated E2E, Lighthouse performance budgets, ML service tests) |
| CodeQL status | Success — run `50607457526` |
| Open CodeQL / Dependabot alerts and open PRs | 0 CodeQL alerts, 0 Dependabot alerts, 0 open PRs |
| Vercel production release | Frontend `X-Release` and `app-release` meta tag `27ac3e4352a3854cad22e6249374cd0e4bcc56d2`; `/api/health` and `/api/ready` JSON `release` match |
| Production `/api/health` and `/api/ready` | `/api/health` 200 (`status=OK`, PostgreSQL connected, production); `/api/ready` 200 (`status=READY`, database + ML service true) |
| Production unauthenticated notification protection | `GET /api/notifications`, `GET /api/notifications?limit=0`, and `DELETE /api/notifications/read` returned `401` with `success: false`, `authenticated: false`, and `"Authentication required."` |
| Production manual smoke workflow | Success — run `50607855518` on `27ac3e4` |
| Production manual uptime workflow | Success — run `50607858140` on `27ac3e4` |
| Scheduled workflow recheck | Latest observed scheduled uptime success `50588694218` on `b5ebb50` (2026-12-20T05:59:39Z); manual dispatches on `27ac3e4` pass |
| Working tree clean except untouched `recommendation-log.json` | Confirmed before the evidence commit; `recommendation-log.json` remains untracked and untouched |

---

## 13D. Deferred / Follow-ups Carried Forward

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
  aggregate endpoint needs to scale to large account counts, and historical
  trend/audit snapshots of platform monitoring health.
- Phase 13 future enhancements: cursor-based pagination for large notification
  volumes, configurable retention/archival or scheduled cleanup (clear-read is
  currently user-initiated and irreversible), customizable page size, and
  richer notification search/sorting.
