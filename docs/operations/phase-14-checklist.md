# Phase 14 — Notification Search, Sorting, and Cursor Pagination Checklist

Started 2026-12-22. Scope and verification are tracked here.

Related documents:

- [`docs/operations/notifications.md`](./notifications.md) — notification API, query validation, cursor semantics, dashboard behavior, accessibility, and tests
- [`docs/security/rbac.md`](../security/rbac.md) — user-scoping policy for notification routes, including cursor ownership
- [`docs/operations/phase-13-checklist.md`](./phase-13-checklist.md) — prior notification filtering, offset pagination, and read-cleanup record
- [`docs/operations/model-monitoring.md`](./model-monitoring.md) — alert sync and notification integration

---

## 14A. Implementation

| Item | Status | Evidence / notes |
| --- | --- | --- |
| Query validation | Done | `backend/src/controllers/notification.controller.js`: `parseNotificationListQuery` adds `q` (single string, trimmed, max `100` characters, empty/whitespace ignored), `sort` (`newest`, `oldest`, default `newest`), and `cursor` (trimmed id matching `^[A-Za-z0-9_-]{1,100}$`); repeated/array values are rejected, and `cursor` cannot be combined with any explicit `offset` |
| Search, sort, and cursor list | Done | `getNotifications` adds case-insensitive `contains` search across `title`, `message`, and `relatedMetric`, orders by `createdAt desc, id desc` (`newest`) or `createdAt asc, id asc` (`oldest`), looks up the cursor only with `{ id: cursor, userId }`, and applies keyset comparison on `(createdAt, id)` in the active sort direction using `take: limit + 1` to compute `hasMore` without a second page query |
| Backward-compatible response | Done | Existing `notifications`, `unreadCount`, `counts`, and offset `pagination` fields are preserved; `pagination` adds `mode` (`offset` or `cursor`) and `nextCursor` (last returned id when `hasMore`, otherwise `null`); `offset` is numeric in offset mode and `null` in cursor mode; `total` remains the full filtered/search total |
| Safe cursor errors | Done | Unknown or foreign cursor ids throw `NotificationQueryError`; `backend/src/routes/notification.routes.js` returns a safe `400` body for that error and delegates other failures to `next(error)`, because the production global error handler masks thrown error messages as `"Internal server error."` |
| Dashboard state and data flow | Done | `frontend/src/app/dashboard/page.tsx`: sort state, search input/applied search state, `nextCursor` state, 300 ms debounce timer with cleanup, first-page reloads on filter/search/sort/refresh/clear-read that reset the cursor, cursor-backed **Load more** with an offset fallback for responses without `nextCursor`, staleness guard, and cursor adjustment when deleting the current cursor item |
| Dashboard notification UI | Done | Embedded `NotificationDropdown`: labelled **Search notifications** `type="search"` box with icon clear button (`aria-label="Clear notification search"`), labelled **Sort notifications** selector (**Newest first**, **Oldest first**), search-specific empty state with **Clear search**, `${listTotal} matching` summary when filtering or searching, and `data-notification-id` on cards for deterministic ordering assertions |
| Accessibility | Done | New search box and sort selector have associated labels, the icon-only clear control has an explicit accessible name, muted text tokens remain `/60` or stronger, and the both-theme notification-dialog axe scan now asserts the search and sort controls are rendered before scanning |
| Backend integration tests | Done | `backend/tests/api.test.js`: `"searches, sorts, and cursor-paginates notifications"` verifies case-insensitive title/message/metric search, newest/oldest ordering, combined search + type + status filtering, keyset cursor pages in both sort directions with `mode`/`nextCursor`/`offset: null`/`hasMore`, invalid `q` (repeated and overlong), invalid/repeated `sort`, invalid/missing `cursor`, `cursor` + `offset`, and a foreign user's cursor all returning safe `400`; suite is now 52 tests |
| Full-stack notification E2E | Done | `frontend/e2e-fullstack/notifications.spec.ts`: mocked pagination now proves first page requests `offset=0` and **Load more** requests `cursor=paged-notification-20` without `offset`; new test covers debounced `q=churn` search, filtered counts, no-results state with **Clear search**, and **Oldest first** requests with ordered cards |
| Accessibility E2E | Done | `frontend/e2e-fullstack/accessibility.spec.ts`: confirms the notification dialog's search box and sort selector are visible alongside existing both-theme axe scans |
| Dependency audit remediation | Done | `backend/package.json` / `backend/package-lock.json`: added an npm override `mysql2: 3.27.0` for Prisma's transitive `mysql2@3.24.4` dependency affected by newly published GHSA-f763-mv98-7rv9 (`<=3.24.6`); Prisma remains `7.10.1`, client generation succeeds, and backend audit reports 0 vulnerabilities. `ml-service/requirements.txt`: removed the unused `matplotlib`/`pillow` plotting stack (and its exclusive transitive pins) affected by GHSA-rr9w-vmjp-9cg9 / CVE-2026-137940 (no fixed Pillow release available); the ML service has no image or chart code, and `pip-audit` reports no known vulnerabilities. Triage recorded in `docs/security/dependency-triage.md` |
| No schema or external delivery changes | Done | Reuses the existing `Notification` table and indexes; no Prisma migration, scheduler, email/webhook delivery, retention worker, or changes to the frozen V4.1 forecasting pipeline |
| Documentation | Done | `README.md` feature/API/testing/validation/hardening/status/Phase 14 updates, `docs/operations/notifications.md` API/cursor/dashboard/testing updates, `docs/security/rbac.md` scoping/tests updates, `docs/security/dependency-triage.md` 2026-12-22 advisory resolutions, and this checklist |

---

## 14B. Local Verification (2026-12-22)

| Check | Result |
| --- | --- |
| Backend integration tests (`npm test`) | 52/52 pass, including the new search/sort/cursor pagination and validation test |
| Backend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities after the `mysql2` override; Prisma client generation succeeds |
| Frontend typecheck (`npx tsc --noEmit`) | Pass |
| Frontend lint (`npm run lint`) | Pass |
| Frontend unit tests (`npm run test:unit`) | 17/17 pass |
| Frontend production build (`npm run build`) | Pass |
| Frontend dependency audit (`npm audit --audit-level=high`) | 0 vulnerabilities |
| ML service clean-environment tests and audit | Clean virtual environment installed from updated `requirements-dev.txt`: `pytest` 4/4 pass; `pip-audit -r requirements-dev.txt` and `-r requirements.txt` report `No known vulnerabilities found` |
| Full-stack non-visual E2E (`accessibility`, `admin`, `authenticated`, `keyboard`, `monitoring`, `notifications`) | 23/23 pass in one run: accessibility 4/4, admin 3/3, authenticated 6/6, keyboard 3/3, monitoring 4/4, notifications 3/3 |
| Visual snapshots | Not run locally on Windows; committed baselines are Linux-only and CI verifies them. The notification dialog remains closed in existing visual captures, so no baseline regeneration is expected. No Windows snapshots are committed |
| Working tree hygiene | `frontend/AGENTS.md` restored after dev-server auto-modification; no generated logs or Windows snapshots; `recommendation-log.json` untouched and untracked |

---

## 14C. Release Verification (Pending)

| Check | Result |
| --- | --- |
| Commit pushed to `main` | Pending |
| GitHub Actions CI (`frontend`, `backend`, `full-stack-e2e`, `lighthouse`, `ml`) | Pending |
| CodeQL status | Pending |
| Open CodeQL / Dependabot alerts and open PRs | Pending |
| Vercel production release | Pending |
| Production `/api/health` and `/api/ready` | Pending |
| Production unauthenticated notification protection (including search/sort/cursor queries) | Pending |
| Production manual smoke workflow | Pending |
| Production manual uptime workflow | Pending |
| Scheduled workflow recheck | Pending |
| Working tree clean except untouched `recommendation-log.json` | Pending |

---

## 14D. Deferred / Follow-ups Carried Forward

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
- Phase 13 future enhancements: configurable retention/archival or scheduled
  cleanup (clear-read is currently user-initiated and irreversible) and
  customizable page size.
- Phase 14 future enhancements: dedicated full-text/trigram indexing for
  search if per-user notification volume grows substantially, richer search
  filters (type/date-range qualifiers), notification preference controls for
  in-app items, and email/webhook delivery channels (currently in-app only).
